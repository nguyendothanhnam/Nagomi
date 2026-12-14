package com.example.Nagomi.service;

import com.example.Nagomi.model.*;
import com.example.Nagomi.repository.*;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@Service
public class ChatInboxService {
    private final ChatInboxRepository inbox;
    private final ChatAccessService access;
    private final PrivateMessageRepository privateMessages;
    private final ChannelMessageRepository channelMessages;
    private final ServerMemberRepository memberships;
    private final ChannelRepository channels;
    private final SimpMessagingTemplate events;
    public ChatInboxService(ChatInboxRepository inbox, ChatAccessService access, PrivateMessageRepository privateMessages,
            ChannelMessageRepository channelMessages, ServerMemberRepository memberships, ChannelRepository channels, SimpMessagingTemplate events) {
        this.inbox=inbox; this.access=access; this.privateMessages=privateMessages; this.channelMessages=channelMessages;
        this.memberships=memberships; this.channels=channels; this.events=events;
    }

    private void event(Long userId, String action, String type, Long targetId, Long serverId, Object message, boolean mentioned) {
        Map<String,Object> data=new HashMap<>(); data.put("action",action);data.put("type",type);data.put("targetId",targetId);
        data.put("serverId",serverId);data.put("message",message);data.put("mentioned",mentioned);
        events.convertAndSend("/topic/chat.inbox."+userId,(Object)data);
    }

    public void sent(PrivateMessage message) {
        for (Long userId : new HashSet<>(List.of(message.getSenderId(), message.getReceiverId()))) {
            Long peer=userId.equals(message.getSenderId()) ? message.getReceiverId() : message.getSenderId();
            inbox.track(userId,"PRIVATE",peer,null,access.user(peer).getUsername(),message.getId(),null);
            event(userId,"MESSAGE","PRIVATE",peer,null,message,false);
        }
    }
    public void sent(ChannelMessage message, Channel channel) {
        for (User member:access.channelMembers(channel)) {
            inbox.track(member.getId(),"CHANNEL",channel.getId(),channel.getServer().getId(),channel.getName(),message.getId(),null);
            event(member.getId(),"MESSAGE","CHANNEL",channel.getId(),channel.getServer().getId(),message,
                    message.getMentions().contains(member.getId()));
        }
    }
    public void changed(PrivateMessage message) {
        event(message.getSenderId(),"REFRESH","PRIVATE",message.getReceiverId(),null,null,false);
        event(message.getReceiverId(),"REFRESH","PRIVATE",message.getSenderId(),null,null,false);
    }
    public void changed(ChannelMessage message) {
        Channel channel=access.channel(message.getChannel().getId(),message.getSender().getId());
        for(User member:access.channelMembers(channel)) event(member.getId(),"REFRESH","CHANNEL",channel.getId(),channel.getServer().getId(),null,false);
    }

    private void bootstrap(Long userId) {
        // Legacy private conversations are discovered once, not on every unread refresh.
        if (inbox.initialized(userId)) return;
        Map<Long,Long> peers=new HashMap<>();
        privateMessages.findWhere("senderId",userId).forEach(m -> peers.merge(m.getReceiverId(),m.getId(),Math::max));
        privateMessages.findWhere("receiverId",userId).forEach(m -> peers.merge(m.getSenderId(),m.getId(),Math::max));
        peers.forEach((peer,latest)->inbox.track(userId,"PRIVATE",peer,null,access.user(peer).getUsername(),latest,null));
        inbox.initializedUser(userId);
    }

    public List<Map<String,Object>> summary(Long userId) {
        bootstrap(userId);
        List<ChatInboxRepository.Entry> existing=inbox.entries(userId);
        Set<Long> known=new HashSet<>(); existing.stream().filter(e->"CHANNEL".equals(e.type())).forEach(e->known.add(e.targetId()));
        // Discover channels joined before this feature, or since the last refresh.
        for(ServerMember membership:memberships.findWhere("user.id",userId)) {
            if (membership.getServer()==null) continue;
            for(Channel channel:channels.findWhere("server.id",membership.getServer().getId())) {
                if (!"TEXT".equals(channel.getType()) || known.contains(channel.getId())) continue;
                var latest=channelMessages.page(channel.getId(),null,1);
                inbox.track(userId,"CHANNEL",channel.getId(),membership.getServer().getId(),channel.getName(),latest.isEmpty()?0:latest.getFirst().getId(),null);
                known.add(channel.getId());
            }
        }
        List<Map<String,Object>> result=new ArrayList<>();
        for(var entry:inbox.entries(userId)) {
            String title=entry.title();
            if ("CHANNEL".equals(entry.type())) {
                try { title=access.channel(entry.targetId(),userId).getName(); }
                catch (ResponseStatusException ex) { if(ex.getStatusCode().value()==403 || ex.getStatusCode().value()==404) continue; throw ex; }
            }
            long unread="CHANNEL".equals(entry.type())?channelMessages.unread(entry.targetId(),userId,entry.lastReadId()):privateMessages.unread(userId,entry.targetId(),entry.lastReadId());
            long mentions="CHANNEL".equals(entry.type())?channelMessages.unreadMentions(entry.targetId(),userId,entry.lastReadId()):0;
            Map<String,Object> row=new HashMap<>();row.put("type",entry.type());row.put("targetId",entry.targetId());row.put("serverId",entry.serverId());
            row.put("title",title);row.put("lastReadId",entry.lastReadId());row.put("latestMessageId",entry.latestMessageId());row.put("unread",unread);row.put("mentions",mentions);
            result.add(row);
        }
        return result;
    }

    public void read(Long userId, String type, Long target, long messageId) {
        if(messageId<=0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        Long serverId=null; String title;
        if("CHANNEL".equals(type)) {
            Channel channel=access.channel(target,userId); serverId=channel.getServer().getId();title=channel.getName();
            ChannelMessage message=channelMessages.findById(messageId).filter(m->target.equals(m.getChannel().getId()))
                    .orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));
        } else if("PRIVATE".equals(type)) {
            PrivateMessage message=privateMessages.findById(messageId).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND));
            access.privateMessage(message,userId);
            if(!((userId.equals(message.getSenderId())&&target.equals(message.getReceiverId()))
                    ||(target.equals(message.getSenderId())&&userId.equals(message.getReceiverId()))))
                throw new ResponseStatusException(HttpStatus.FORBIDDEN);
            title=access.user(target).getUsername();
        } else throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        inbox.track(userId,type,target,serverId,title,messageId,messageId);
        event(userId,"READ",type,target,serverId,null,false);
    }
}
