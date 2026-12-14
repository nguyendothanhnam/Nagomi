package com.example.Nagomi;

import com.example.Nagomi.model.*;
import com.example.Nagomi.repository.*;
import com.example.Nagomi.service.*;
import com.example.Nagomi.dto.request.ChatSendRequest;
import org.junit.jupiter.api.*;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.web.server.ResponseStatusException;
import java.time.*;
import java.util.*;
import java.util.stream.LongStream;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ChatFeaturesTests {
    ChatAccessService access;PrivateMessageRepository privateMessages;ChannelMessageRepository channelMessages;
    ChatInboxService inbox;SimpMessagingTemplate events;ChatMessageService service;Channel channel;
    @BeforeEach void setup() {
        access=mock(ChatAccessService.class);privateMessages=mock(PrivateMessageRepository.class);channelMessages=mock(ChannelMessageRepository.class);
        inbox=mock(ChatInboxService.class);events=mock(SimpMessagingTemplate.class);service=new ChatMessageService(access,privateMessages,channelMessages,inbox,events);
        Server server=new Server();server.setId(10L);channel=new Channel();channel.setId(101L);channel.setName("chung");channel.setType("TEXT");channel.setServer(server);
        when(access.channel(101L,1L)).thenReturn(channel);
        when(access.user(anyLong())).thenAnswer(i->user(i.getArgument(0)));
        when(access.channelMembers(channel)).thenReturn(List.of(user(1L),user(2L),user(3L)));
        when(channelMessages.save(any())).thenAnswer(i->{ChannelMessage m=i.getArgument(0);m.setId(100L);return m;});
        when(privateMessages.save(any())).thenAnswer(i->{PrivateMessage m=i.getArgument(0);m.setId(200L);return m;});
    }
    User user(Long id) {User u=new User();u.setId(id);u.setUsername("User "+id);return u;}
    ChannelMessage message(long id,String text) {
        var m=new ChannelMessage();m.setId(id);m.setContent(text);m.setSender(user(2L));m.setChannel(channel);m.setType("TEXT");m.setTimestamp(LocalDateTime.of(2026,12,14,9,0));return m;
    }
    ChatMessageService.Filters none() {return new ChatMessageService.Filters(null,null,null,null,false);}
    @Test void paginationReturnsNewestFirstAndAnExclusiveCursor() {
        when(channelMessages.page(101L,null,3)).thenReturn(List.of(message(5,"a"),message(4,"b"),message(3,"c")));
        var page=service.channelPage(1L,101L,null,2,none());
        assertEquals(List.of(5L,4L),page.items().stream().map(ChannelMessage::getId).toList());assertEquals(4L,page.nextBefore());assertTrue(page.hasMore());
    }
    @Test void searchFindsLegacyMessagesBeyondFirstPageAndHandlesAccents() {
        var rows=LongStream.rangeClosed(1,150).mapToObj(id->message(id,id==5?"Thông báo họp nhóm":"khác")).sorted(Comparator.comparing(ChannelMessage::getId).reversed()).toList();
        when(channelMessages.page(eq(101L),any(),anyInt())).thenAnswer(i->{Long before=i.getArgument(1);int size=i.getArgument(2);return rows.stream().filter(m->before==null||m.getId()<before).limit(size).toList();});
        var result=service.channelPage(1L,101L,null,25,new ChatMessageService.Filters("hop nhom",null,null,null,false));
        assertEquals(List.of(5L),result.items().stream().map(ChannelMessage::getId).toList());assertFalse(result.hasMore());
        verify(channelMessages).page(101L,51L,101);
    }
    @Test void searchStopsAtScanBudgetAndReturnsContinuationEvenWithoutMatches() {
        when(channelMessages.page(eq(101L),any(),eq(101))).thenAnswer(i->{Long before=i.getArgument(1);long top=before==null?3000:before-1;return LongStream.iterate(top,id->id-1).limit(101).mapToObj(id->message(id,"none")).toList();});
        var result=service.channelPage(1L,101L,null,25,new ChatMessageService.Filters("missing",null,null,null,false));
        assertTrue(result.items().isEmpty());assertTrue(result.hasMore());assertEquals(2001L,result.nextBefore());
        verify(channelMessages,times(10)).page(eq(101L),any(),eq(101));
    }
    @Test void senderDateAndPinnedFiltersCombine() {
        ChannelMessage pinned=message(8,"hello");pinned.setPinned(true);
        when(channelMessages.page(101L,null,101)).thenReturn(List.of(pinned,message(7,"hello")));
        var result=service.channelPage(1L,101L,null,20,new ChatMessageService.Filters("hello",2L,LocalDate.of(2026,12,14),LocalDate.of(2026,12,14),true));
        assertEquals(1,result.items().size());assertEquals(8L,result.items().getFirst().getId());
    }
    @Test void rejectsUnboundedAndInvalidQueries() {
        assertThrows(ResponseStatusException.class,()->service.channelPage(1L,101L,null,10000,none()));
        assertThrows(ResponseStatusException.class,()->service.channelPage(1L,101L,-1L,20,none()));
        assertThrows(ResponseStatusException.class,()->service.channelPage(1L,101L,null,20,new ChatMessageService.Filters("x".repeat(101),null,null,null,false)));
    }
    @Test void mentionsAreDeduplicatedRestrictedToMembersAndExcludeAuthor() {
        assertEquals(List.of(2L,3L),service.mentions("@[Two](2) @[Duplicate](2) @[Self](1) @[Outsider](99) @[Three](3)",channel,1L));
        assertTrue(service.mentions("test @plain",channel,1L).isEmpty());
    }
    @Test void sendUsesAuthenticatedSenderAndPublishesOnlyAfterSave() {
        var saved=service.sendChannel(1L,101L,new ChatSendRequest("@[Two](2) hello","TEXT",null,null));
        assertEquals(1L,saved.getSender().getId());assertEquals(List.of(2L),saved.getMentions());assertNull(saved.getSender().getPassword());assertFalse(saved.isPinned());
        var order=inOrder(channelMessages,events,inbox);order.verify(channelMessages).save(any());order.verify(events).convertAndSend(eq("/topic/channel/101"),any(Object.class));order.verify(inbox).sent(saved,channel);
    }
    @Test void failedSaveDoesNotSendNotifications() {
        doThrow(new IllegalStateException("storage failed")).when(channelMessages).save(any());
        assertThrows(IllegalStateException.class,()->service.sendChannel(1L,101L,new ChatSendRequest("hello","TEXT",0,null)));
        verifyNoInteractions(events,inbox);
    }
    @Test void replyCannotReferenceAnotherChannel() {
        ChannelMessage other=message(9,"secret");Channel otherChannel=new Channel();otherChannel.setId(999L);other.setChannel(otherChannel);
        when(channelMessages.findById(9L)).thenReturn(Optional.of(other));
        assertThrows(ResponseStatusException.class,()->service.sendChannel(1L,101L,new ChatSendRequest("hello","TEXT",0,9L)));
        verify(channelMessages,never()).save(any());
    }
    @Test void forbiddenChannelCannotBeSearched() {
        when(access.channel(101L,1L)).thenThrow(new ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN));
        assertThrows(ResponseStatusException.class,()->service.channelPage(1L,101L,null,20,none()));verifyNoInteractions(channelMessages);
    }
    @Test void privateSendNormalizesMessageAndNotifiesInbox() {
        var saved=service.sendPrivate(1L,2L,new ChatSendRequest(" hello ","TEXT",0,null));
        assertEquals("hello",saved.getContent());assertEquals(1L,saved.getSenderId());assertEquals(2L,saved.getReceiverId());verify(inbox).sent(saved);
        assertThrows(ResponseStatusException.class,()->service.sendPrivate(1L,1L,new ChatSendRequest("hello","TEXT",0,null)));
    }
    @Test void contextCannotLeakPrivateMessagesFromAnotherPair() {
        PrivateMessage message=new PrivateMessage();message.setSenderId(2L);message.setReceiverId(3L);
        when(privateMessages.findById(9L)).thenReturn(Optional.of(message));
        doThrow(new ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN)).when(access).privateMessage(message,1L);
        assertThrows(ResponseStatusException.class,()->service.context(1L,"PRIVATE",2L,9L));
        verify(privateMessages,never()).page(anyLong(),anyLong(),any(),anyInt());
    }
}
