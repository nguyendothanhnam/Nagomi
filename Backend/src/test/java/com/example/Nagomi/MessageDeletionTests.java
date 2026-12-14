package com.example.Nagomi;

import com.example.Nagomi.controller.ChatController;
import com.example.Nagomi.model.PrivateMessage;
import com.example.Nagomi.repository.PrivateMessageRepository;
import com.example.Nagomi.util.JwtUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class MessageDeletionTests {
    ChatController controller;
    PrivateMessageRepository repository;
    SimpMessagingTemplate events;
    PrivateMessage message;
    String token(long id) { return "Bearer " + JwtUtils.generateJwtToken(id, "user"); }
    @BeforeEach
    void setup() {
        controller = new ChatController();
        repository = mock(PrivateMessageRepository.class);
        events = mock(SimpMessagingTemplate.class);
        ReflectionTestUtils.setField(controller, "msgRepo", repository);
        ReflectionTestUtils.setField(controller, "messagingTemplate", events);
        ReflectionTestUtils.setField(controller, "inbox", mock(com.example.Nagomi.service.ChatInboxService.class));
        message = new PrivateMessage(); message.setId(10L); message.setSenderId(1L); message.setReceiverId(2L);
        when(repository.findById(10L)).thenReturn(Optional.of(message));
    }
    @Test
    void onlyAuthorCanDelete() {
        assertEquals(403, controller.deletePrivateMessage(10L, token(2L)).getStatusCode().value());
        verify(repository, never()).delete(any()); verifyNoInteractions(events);
    }
    @Test
    void successfulDeletionNotifiesBothUsersAfterPersistence() {
        assertEquals(200, controller.deletePrivateMessage(10L, token(1L)).getStatusCode().value());
        var order = inOrder(repository, events);
        order.verify(repository).delete(message);
        order.verify(events).convertAndSend(eq("/topic/private/1"), any(Object.class));
        order.verify(events).convertAndSend(eq("/topic/private/2"), any(Object.class));
    }
    @Test
    void failedPersistenceDoesNotBroadcastDeletion() {
        doThrow(new IllegalStateException("storage unavailable")).when(repository).delete(message);
        assertThrows(IllegalStateException.class, () -> controller.deletePrivateMessage(10L, token(1L)));
        verifyNoInteractions(events);
    }
}
