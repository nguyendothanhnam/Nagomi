package com.example.Nagomi;

import com.example.Nagomi.controller.CallController;
import com.example.Nagomi.dto.request.CallSignalMessage;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PrivateCallSignalTests {
    @Test
    void audioAndVideoModesSurviveJsonAndRelayToTheRecipient() throws Exception {
        CallController controller = new CallController();
        SimpMessagingTemplate messaging = mock(SimpMessagingTemplate.class);
        ReflectionTestUtils.setField(controller, "messagingTemplate", messaging);
        for (String mode : new String[] { "audio", "video" }) {
            CallSignalMessage signal = new ObjectMapper().readValue("{\"type\":\"CALL_REQUEST\",\"fromUserId\":1,\"toUserId\":2,\"callType\":\"" + mode + "\"}", CallSignalMessage.class);
            assertEquals(mode, signal.getCallType());
            controller.relayCallSignal(signal);
            verify(messaging).convertAndSend("/topic/call.2", signal);
        }
    }
}
