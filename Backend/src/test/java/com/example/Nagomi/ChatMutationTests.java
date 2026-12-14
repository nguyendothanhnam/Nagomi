package com.example.Nagomi;

import com.example.Nagomi.controller.ChatController;
import com.example.Nagomi.model.*;
import com.example.Nagomi.repository.*;
import com.example.Nagomi.service.*;
import com.example.Nagomi.util.JwtUtils;
import org.junit.jupiter.api.*;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ChatMutationTests {
    ChatController controller;ChannelMessageRepository channels;PrivateMessageRepository privateMessages;ChatAccessService access;ChannelMessage message;Channel channel;
    String token(long id) { return "Bearer "+JwtUtils.generateJwtToken(id,"user"); }
    @BeforeEach void setup() {
        controller=new ChatController();channels=mock(ChannelMessageRepository.class);privateMessages=mock(PrivateMessageRepository.class);access=mock(ChatAccessService.class);
        ReflectionTestUtils.setField(controller,"channelMsgRepo",channels);ReflectionTestUtils.setField(controller,"msgRepo",privateMessages);
        ReflectionTestUtils.setField(controller,"chatAccess",access);ReflectionTestUtils.setField(controller,"messagingTemplate",mock(SimpMessagingTemplate.class));
        User sender=new User();sender.setId(1L);channel=new Channel();channel.setId(101L);
        message=new ChannelMessage();message.setId(7L);message.setSender(sender);message.setChannel(channel);message.setType("TEXT");
        when(channels.findById(7L)).thenReturn(Optional.of(message));when(access.channel(101L,2L)).thenReturn(channel);
    }
    @Test void outsiderCannotReactToOrPinChannelMessage() {
        doThrow(new ResponseStatusException(HttpStatus.FORBIDDEN)).when(access).channel(101L,2L);
        assertThrows(ResponseStatusException.class,()->controller.toggleReaction(7L,"👍",token(2L)));
        assertThrows(ResponseStatusException.class,()->controller.togglePin(7L,token(2L)));
        verify(channels,never()).toggleReaction(anyLong(),anyString(),anyLong());verify(channels,never()).togglePin(anyLong());
    }
    @Test void moderatorCanPinOtherAuthorsMessageButOrdinaryMemberCannot() {
        when(access.canPin(channel,2L,1L)).thenReturn(false);
        assertEquals(403,controller.togglePin(7L,token(2L)).getStatusCode().value());
        when(access.canPin(channel,2L,1L)).thenReturn(true);when(channels.togglePin(7L)).thenReturn(message);
        assertEquals(200,controller.togglePin(7L,token(2L)).getStatusCode().value());verify(channels).togglePin(7L);
    }
    @Test void participantsUseAtomicReactionUpdateAndBlankEmojiIsRejected() {
        assertEquals(400,controller.toggleReaction(7L," ",token(2L)).getStatusCode().value());
        when(channels.toggleReaction(7L,"👍",2L)).thenReturn(message);
        assertEquals(200,controller.toggleReaction(7L,"👍",token(2L)).getStatusCode().value());
        verify(channels).toggleReaction(7L,"👍",2L);verify(channels,never()).save(any());
    }
    @Test void privateRecipientMayPinButOutsidersMayNot() {
        PrivateMessage message=new PrivateMessage();message.setId(8L);message.setSenderId(1L);message.setReceiverId(2L);
        when(privateMessages.findById(8L)).thenReturn(Optional.of(message));when(privateMessages.togglePin(8L)).thenReturn(message);
        assertEquals(200,controller.togglePrivatePin(8L,token(2L)).getStatusCode().value());
        assertEquals(403,controller.togglePrivatePin(8L,token(3L)).getStatusCode().value());
        assertEquals(403,controller.togglePrivateReaction(8L,"👍",token(3L)).getStatusCode().value());
    }
}
