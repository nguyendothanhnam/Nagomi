package com.example.Nagomi.service;

import com.example.Nagomi.dto.request.ChatSendRequest;
import com.example.Nagomi.dto.response.MessagePage;
import com.example.Nagomi.model.*;
import com.example.Nagomi.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import java.text.Normalizer;
import java.time.*;
import java.util.*;
import java.util.function.*;
import java.util.regex.Pattern;

@Service
public class ChatMessageService {
    private final ChatAccessService access;
    private final PrivateMessageRepository privateMessages;
    private final ChannelMessageRepository channelMessages;
    private final ChatInboxService inbox;
    private final SimpMessagingTemplate events;
    private static final Pattern MENTION = Pattern.compile("@\\[([^\\]\\r\\n]{1,100})]\\((\\d+)\\)");
    public ChatMessageService(ChatAccessService access, PrivateMessageRepository privateMessages, ChannelMessageRepository channelMessages,
                              ChatInboxService inbox, SimpMessagingTemplate events) {
        this.access=access;this.privateMessages=privateMessages;this.channelMessages=channelMessages;this.inbox=inbox;this.events=events;
    }

    public List<Long> mentions(String content, Channel channel, Long sender) {
        if(content==null) return List.of();
        Set<Long> allowed=new HashSet<>();access.channelMembers(channel).forEach(u->allowed.add(u.getId()));
        LinkedHashSet<Long> found=new LinkedHashSet<>();var matcher=MENTION.matcher(content);
        while(matcher.find()) {
            try { long id=Long.parseLong(matcher.group(2));if(allowed.contains(id)&&!sender.equals(id)) found.add(id); }
            catch(NumberFormatException ignored) { }
            if(found.size()>50) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Tối đa 50 người được nhắc trong một tin.");
        }
        return List.copyOf(found);
    }

    public void validate(ChatSendRequest request) {
        if(request==null || request.content()==null || request.content().isBlank() || request.content().length()>8000
                || !Set.of("TEXT","IMAGE","FILE","VOICE").contains(Objects.requireNonNullElse(request.type(),"TEXT")))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Nội dung tin nhắn không hợp lệ (tối đa 8.000 ký tự).");
        if(!"TEXT".equals(Objects.requireNonNullElse(request.type(),"TEXT"))) {
            try {
                var url=java.net.URI.create(request.content());
                if(!request.content().startsWith("/uploads/") && !Set.of("http","https").contains(Objects.requireNonNullElse(url.getScheme(),"")))
                    throw new IllegalArgumentException();
            } catch(IllegalArgumentException ex) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Nguồn tệp không hợp lệ."); }
        }
    }

    public PrivateMessage sendPrivate(Long user, Long peer, ChatSendRequest request) {
        validate(request);access.user(user);access.user(peer);
        if(user.equals(peer)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Hãy chọn người nhận khác.");
        if(request.replyToId()!=null) {
            var original=privateMessages.findById(request.replyToId()).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));
            access.privateMessage(original,user);access.privateMessage(original,peer);
        }
        PrivateMessage message=new PrivateMessage();message.setSenderId(user);message.setReceiverId(peer);
        message.setContent(request.content().trim());message.setType(Objects.requireNonNullElse(request.type(),"TEXT"));
        message.setDuration(request.duration()==null?0:Math.max(0,Math.min(86400,request.duration())));message.setReplyToId(request.replyToId());
        var saved=privateMessages.save(message);
        events.convertAndSend("/topic/private/"+user,saved);events.convertAndSend("/topic/private/"+peer,saved);
        inbox.sent(saved);return saved;
    }

    public ChannelMessage sendChannel(Long user, Long target, ChatSendRequest request) {
        validate(request);Channel channel=access.channel(target,user);
        if(request.replyToId()!=null && channelMessages.findById(request.replyToId()).filter(m->target.equals(m.getChannel().getId())).isEmpty())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Tin được trả lời không thuộc kênh.");
        ChannelMessage message=new ChannelMessage();message.setSender(access.user(user));
        Channel reference=new Channel();reference.setId(channel.getId());reference.setName(channel.getName());reference.setType(channel.getType());
        message.setChannel(reference);message.setContent(request.content().trim());message.setType(Objects.requireNonNullElse(request.type(),"TEXT"));
        message.setDuration(request.duration()==null?0:Math.max(0,Math.min(86400,request.duration())));message.setReplyToId(request.replyToId());
        message.setMentions("TEXT".equals(message.getType())?mentions(message.getContent(),channel,user):List.of());
        var saved=channelMessages.save(message);events.convertAndSend("/topic/channel/"+target,saved);inbox.sent(saved,channel);return saved;
    }

    public record Filters(String q, Long senderId, LocalDate from, LocalDate to, boolean pinned) {
        public boolean active() { return (q!=null&&!q.isBlank())||senderId!=null||from!=null||to!=null||pinned; }
    }
    private static String normalize(String text) {
        return Normalizer.normalize(Objects.requireNonNullElse(text,""),Normalizer.Form.NFD).replaceAll("\\p{M}","")
                .replace('đ','d').replace('Đ','D').toLowerCase(Locale.ROOT);
    }
    private boolean matches(Filters filter, String content, Long sender, LocalDateTime timestamp, boolean pinned) {
        return (!filter.pinned()||pinned) && (filter.senderId()==null||filter.senderId().equals(sender))
                && (filter.q()==null||normalize(content).contains(normalize(filter.q().trim())))
                && (filter.from()==null||(timestamp!=null&&!timestamp.toLocalDate().isBefore(filter.from())))
                && (filter.to()==null||(timestamp!=null&&!timestamp.toLocalDate().isAfter(filter.to())));
    }

    /** Bounded server-side scan supports legacy messages without a separate full-text engine. */
    private <T> MessagePage<T> scan(Long before, int limit, Filters filters, BiFunction<Long,Integer,List<T>> fetch,
                                   Function<T,Long> id, Predicate<T> predicate) {
        if(limit<1||limit>100||before!=null&&before<=0||filters.q()!=null&&filters.q().length()>100
                || filters.from()!=null&&filters.to()!=null&&filters.from().isAfter(filters.to()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Bộ lọc hoặc con trỏ không hợp lệ.");
        if(!filters.active()) {
            List<T> rows=fetch.apply(before,limit+1);boolean more=rows.size()>limit;List<T> items=rows.stream().limit(limit).toList();
            return new MessagePage<>(items,more?id.apply(items.getLast()):null,more);
        }
        List<T> result=new ArrayList<>();Long cursor=before;int scanned=0;
        while(scanned<1000) {
            List<T> batch=fetch.apply(cursor,101);int available=Math.min(100,batch.size());
            for(int i=0;i<available;i++) {
                T item=batch.get(i);cursor=id.apply(item);scanned++;
                if(predicate.test(item)) result.add(item);
                if(result.size()==limit) {
                    boolean more=i+1<available||batch.size()>100;
                    return new MessagePage<>(result,more?cursor:null,more);
                }
            }
            if(batch.size()<=100) return new MessagePage<>(result,null,false);
        }
        return new MessagePage<>(result,cursor,true);
    }

    public MessagePage<PrivateMessage> privatePage(Long user, Long peer, Long before, int limit, Filters filters) {
        access.user(peer);
        return scan(before,limit,filters,(cursor,size)->privateMessages.page(user,peer,cursor,size),PrivateMessage::getId,
                m->matches(filters,m.getContent(),m.getSenderId(),m.getTimestamp(),m.isPinned()));
    }
    public MessagePage<ChannelMessage> channelPage(Long user, Long target, Long before, int limit, Filters filters) {
        access.channel(target,user);
        return scan(before,limit,filters,(cursor,size)->channelMessages.page(target,cursor,size),ChannelMessage::getId,
                m->matches(filters,m.getContent(),m.getSender().getId(),m.getTimestamp(),m.isPinned()));
    }

    public MessagePage<?> context(Long user, String type, Long target, Long messageId) {
        if(messageId==null||messageId<=0||messageId==Long.MAX_VALUE) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        if("CHANNEL".equals(type)) {
            access.channel(target,user);
            channelMessages.findById(messageId).filter(m->target.equals(m.getChannel().getId())).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));
            var older=channelMessages.page(target,messageId+1,31);var newer=channelMessages.newer(target,messageId,15);
            List<ChannelMessage> items=new ArrayList<>(older.stream().limit(30).toList());items.addAll(newer);items.sort(Comparator.comparing(ChannelMessage::getId).reversed());
            return new MessagePage<>(items,older.size()>30?older.get(29).getId():null,older.size()>30);
        }
        var original=privateMessages.findById(messageId).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));
        access.privateMessage(original,user);access.privateMessage(original,target);
        var older=privateMessages.page(user,target,messageId+1,31);var newer=privateMessages.newer(user,target,messageId,15);
        List<PrivateMessage> items=new ArrayList<>(older.stream().limit(30).toList());items.addAll(newer);items.sort(Comparator.comparing(PrivateMessage::getId).reversed());
        return new MessagePage<>(items,older.size()>30?older.get(29).getId():null,older.size()>30);
    }
}
