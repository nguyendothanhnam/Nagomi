package com.example.Nagomi;

import com.example.Nagomi.config.WebSocketConfig;
import com.example.Nagomi.service.MusicAccessService;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageBuilder;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MusicWebSocketTests {
    @Test
    void voiceIdentityCannotBeForgedToStealDjRoleOrRemoveTheDj() {
        var access = mock(MusicAccessService.class);
        var registration = mock(ChannelRegistration.class);
        new WebSocketConfig(access).configureClientInboundChannel(registration);
        var captured = ArgumentCaptor.forClass(ChannelInterceptor.class);
        verify(registration).interceptors(captured.capture());
        var interceptor = captured.getValue();
        var user = new com.example.Nagomi.model.User(); user.setId(1L);
        var member = new com.example.Nagomi.model.ServerMember(); member.setUser(user);
        when(access.requireMember(101L, "Bearer signed")).thenReturn(member);
        var session = new java.util.HashMap<String, Object>();
        var headers = StompHeaderAccessor.create(StompCommand.SEND);
        headers.setDestination("/app/voice.join/101");
        headers.setNativeHeader("Authorization", "Bearer signed");
        headers.setSessionAttributes(session);
        var forgedJoin = MessageBuilder.createMessage("{\"id\":2}".getBytes(), headers.getMessageHeaders());
        assertThrows(RuntimeException.class, () -> interceptor.preSend(forgedJoin, null));
        var validJoin = MessageBuilder.createMessage("{\"id\":1}".getBytes(), headers.getMessageHeaders());
        assertNotNull(interceptor.preSend(validJoin, null));
        headers = StompHeaderAccessor.create(StompCommand.SEND);
        headers.setSessionAttributes(session);
        headers.setDestination("/app/voice.leave/101/2");
        var forgedLeave = MessageBuilder.createMessage(new byte[0], headers.getMessageHeaders());
        assertThrows(RuntimeException.class, () -> interceptor.preSend(forgedLeave, null));
        headers = StompHeaderAccessor.create(StompCommand.SEND);
        headers.setSessionAttributes(session);
        headers.setDestination("/app/voice.leave/101/1");
        var validLeave = MessageBuilder.createMessage(new byte[0], headers.getMessageHeaders());
        assertNotNull(interceptor.preSend(validLeave, null));
    }

    @Test
    void musicSubscriptionsRequireMembershipAndClientsCannotForgeBroadcasts() {
        var access = mock(MusicAccessService.class);
        var registration = mock(ChannelRegistration.class);
        new WebSocketConfig(access).configureClientInboundChannel(registration);
        var captured = ArgumentCaptor.forClass(ChannelInterceptor.class);
        verify(registration).interceptors(captured.capture());
        var interceptor = captured.getValue();

        var headers = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        headers.setDestination("/topic/music.sync.101");
        headers.setNativeHeader("Authorization", "Bearer signed");
        var message = MessageBuilder.createMessage(new byte[0], headers.getMessageHeaders());
        assertNotNull(interceptor.preSend(message, null));
        verify(access).requireMember(101L, "Bearer signed");

        headers = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        headers.setDestination("/topic/music.sync.*");
        var wildcard = MessageBuilder.createMessage(new byte[0], headers.getMessageHeaders());
        assertThrows(RuntimeException.class, () -> interceptor.preSend(wildcard, null));

        headers = StompHeaderAccessor.create(StompCommand.SEND);
        headers.setDestination("/topic/music.sync.101");
        var forged = MessageBuilder.createMessage(new byte[0], headers.getMessageHeaders());
        assertThrows(RuntimeException.class, () -> interceptor.preSend(forged, null));
    }
}
