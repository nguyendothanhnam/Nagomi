package com.example.Nagomi;

import com.example.Nagomi.config.WebSocketConfig;
import com.example.Nagomi.service.*;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.stomp.*;
import org.springframework.messaging.support.*;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ChatSubscriptionTests {
    @Test void usersCannotSubscribeToAnotherInboxPrivateFeedOrForbiddenChannel() {
        var access=mock(ChatAccessService.class);when(access.identity("Bearer signed")).thenReturn(1L);
        when(access.channel(999L,1L)).thenThrow(new ResponseStatusException(HttpStatus.FORBIDDEN));
        var config=new WebSocketConfig(mock(MusicAccessService.class));ReflectionTestUtils.setField(config,"chatAccess",access);
        var registration=mock(ChannelRegistration.class);config.configureClientInboundChannel(registration);
        var capture=ArgumentCaptor.forClass(ChannelInterceptor.class);verify(registration).interceptors(capture.capture());var guard=capture.getValue();
        for(String destination:new String[]{"/topic/chat.inbox.2","/topic/private/2","/topic/channel/999","/topic/channel/*","/topic/chat.inbox.*"}) {
            var headers=StompHeaderAccessor.create(StompCommand.SUBSCRIBE);headers.setDestination(destination);headers.setNativeHeader("Authorization","Bearer signed");
            var message=MessageBuilder.createMessage(new byte[0],headers.getMessageHeaders());
            assertThrows(RuntimeException.class,()->guard.preSend(message,null),destination);
        }
        for(String destination:new String[]{"/topic/private/1","/topic/chat.inbox.1"}) {
            var headers=StompHeaderAccessor.create(StompCommand.SUBSCRIBE);headers.setDestination(destination);headers.setNativeHeader("Authorization","Bearer signed");
            assertNotNull(guard.preSend(MessageBuilder.createMessage(new byte[0],headers.getMessageHeaders()),null));
        }
    }
    @Test void clientsCannotForgeInboxOrMessageBroadcasts() {
        var config=new WebSocketConfig(mock(MusicAccessService.class));var registration=mock(ChannelRegistration.class);config.configureClientInboundChannel(registration);
        var capture=ArgumentCaptor.forClass(ChannelInterceptor.class);verify(registration).interceptors(capture.capture());
        for(String destination:new String[]{"/topic/chat.inbox.1","/topic/private/1","/topic/channel/101"}) {
            var headers=StompHeaderAccessor.create(StompCommand.SEND);headers.setDestination(destination);
            var message=MessageBuilder.createMessage(new byte[0],headers.getMessageHeaders());assertThrows(RuntimeException.class,()->capture.getValue().preSend(message,null));
        }
    }
}
