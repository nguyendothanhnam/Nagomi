package com.example.Nagomi;

import com.example.Nagomi.model.*;
import com.example.Nagomi.repository.*;
import com.example.Nagomi.service.*;
import com.google.api.core.ApiFutures;
import com.google.cloud.firestore.*;
import org.junit.jupiter.api.*;
import org.mockito.ArgumentCaptor;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ChatInboxTests {
    ChatInboxRepository repository;ChatAccessService access;PrivateMessageRepository privateMessages;ChannelMessageRepository channelMessages;
    ServerMemberRepository members;ChannelRepository channels;SimpMessagingTemplate events;ChatInboxService inbox;
    @BeforeEach void setup() {
        repository=mock(ChatInboxRepository.class);access=mock(ChatAccessService.class);privateMessages=mock(PrivateMessageRepository.class);
        channelMessages=mock(ChannelMessageRepository.class);members=mock(ServerMemberRepository.class);channels=mock(ChannelRepository.class);events=mock(SimpMessagingTemplate.class);
        inbox=new ChatInboxService(repository,access,privateMessages,channelMessages,members,channels,events);
        when(repository.initialized(1L)).thenReturn(true);
    }
    @Test void unreadSummaryIncludesOnlyAuthorizedChannelsAndCountsMentionsSeparately() {
        when(repository.entries(1L)).thenReturn(List.of(
                new ChatInboxRepository.Entry(1L,"CHANNEL",101L,10L,"chung",5,12),
                new ChatInboxRepository.Entry(1L,"CHANNEL",999L,10L,"secret",0,9),
                new ChatInboxRepository.Entry(1L,"PRIVATE",2L,null,"Nam",3,20)));
        Channel channel=new Channel();channel.setName("chung");when(access.channel(101L,1L)).thenReturn(channel);
        when(access.channel(999L,1L)).thenThrow(new ResponseStatusException(HttpStatus.FORBIDDEN));
        when(channelMessages.unread(101L,1L,5)).thenReturn(4L);when(channelMessages.unreadMentions(101L,1L,5)).thenReturn(2L);
        when(privateMessages.unread(1L,2L,3)).thenReturn(1L);
        var result=inbox.summary(1L);assertEquals(2,result.size());assertEquals(4L,result.getFirst().get("unread"));assertEquals(2L,result.getFirst().get("mentions"));
        verify(channelMessages,never()).unread(eq(999L),anyLong(),anyLong());
    }
    @Test void acknowledgingAnotherConversationDoesNotChangeReadState() {
        PrivateMessage message=new PrivateMessage();message.setSenderId(2L);message.setReceiverId(1L);when(privateMessages.findById(50L)).thenReturn(Optional.of(message));
        assertThrows(ResponseStatusException.class,()->inbox.read(1L,"PRIVATE",3L,50L));
        verify(repository,never()).track(anyLong(),anyString(),anyLong(),any(),any(),anyLong(),any());
    }
    @Test void readMarkerPersistsAndNotifiesAllDevicesForSameUser() {
        PrivateMessage message=new PrivateMessage();message.setSenderId(2L);message.setReceiverId(1L);when(privateMessages.findById(50L)).thenReturn(Optional.of(message));
        User peer=new User();peer.setUsername("Nam");when(access.user(2L)).thenReturn(peer);
        inbox.read(1L,"PRIVATE",2L,50L);
        verify(repository).track(1L,"PRIVATE",2L,null,"Nam",50L,50L);
        verify(events).convertAndSend(eq("/topic/chat.inbox.1"),any(Object.class));
    }
    @Test void channelNotificationFanoutUsesOnlyMembersAndMarksTargetedMentions() {
        Server server=new Server();server.setId(10L);Channel channel=new Channel();channel.setId(101L);channel.setName("chung");channel.setServer(server);
        User author=new User();author.setId(1L);User recipient=new User();recipient.setId(2L);when(access.channelMembers(channel)).thenReturn(List.of(author,recipient));
        ChannelMessage message=new ChannelMessage();message.setId(7L);message.setSender(author);message.setChannel(channel);message.setMentions(List.of(2L));
        inbox.sent(message,channel);
        var data=ArgumentCaptor.forClass(Object.class);verify(events).convertAndSend(eq("/topic/chat.inbox.2"),data.capture());
        assertEquals(true,((Map<?,?>)data.getValue()).get("mentioned"));
        verify(repository).track(2L,"CHANNEL",101L,10L,"chung",7L,null);
        verify(events,never()).convertAndSend(eq("/topic/chat.inbox.99"),any(Object.class));
    }
    @Test @SuppressWarnings({"unchecked","rawtypes"})
    void readAndLatestCursorsNeverMoveBackwardsWhenDevicesRace() throws Exception {
        Firestore firestore=mock(Firestore.class);CollectionReference collection=mock(CollectionReference.class);DocumentReference ref=mock(DocumentReference.class);
        Transaction tx=mock(Transaction.class);DocumentSnapshot snapshot=mock(DocumentSnapshot.class);
        when(firestore.collection("chat_inbox")).thenReturn(collection);when(collection.document("1_PRIVATE_2")).thenReturn(ref);
        when(tx.get(ref)).thenReturn(ApiFutures.immediateFuture(snapshot));when(snapshot.exists()).thenReturn(true);
        when(snapshot.getLong("lastReadId")).thenReturn(100L);when(snapshot.getLong("latestMessageId")).thenReturn(150L);
        doAnswer(invocation->{Transaction.Function<Object> callback=invocation.getArgument(0);return ApiFutures.immediateFuture(callback.updateCallback(tx));})
                .when(firestore).runTransaction(any(Transaction.Function.class));
        new ChatInboxRepository(firestore).track(1L,"PRIVATE",2L,null,"Nam",120L,80L);
        var data=ArgumentCaptor.forClass(Map.class);verify(tx).set(eq(ref),data.capture());
        assertEquals(100L,data.getValue().get("lastReadId"));assertEquals(150L,data.getValue().get("latestMessageId"));
    }
}
