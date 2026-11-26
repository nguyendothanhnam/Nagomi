package com.example.Nagomi;

import com.example.Nagomi.controller.ServerController;
import com.example.Nagomi.model.Server;
import com.example.Nagomi.model.ServerMember;
import com.example.Nagomi.model.User;
import com.example.Nagomi.repository.ServerRepository;
import com.example.Nagomi.repository.ServerMemberRepository;
import com.example.Nagomi.repository.UserRepository;
import com.example.Nagomi.service.VoiceService;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ServerPresenceTests {
    @Test
    void serverResponsesUseCurrentUsersAndVoicePresenceWithoutSavingSnapshots() {
        ServerController controller = new ServerController();
        ServerRepository servers = mock(ServerRepository.class);
        ServerMemberRepository memberships = mock(ServerMemberRepository.class);
        UserRepository users = mock(UserRepository.class);
        VoiceService voice = new VoiceService();
        ReflectionTestUtils.setField(controller, "serverRepo", servers);
        ReflectionTestUtils.setField(controller, "memberRepo", memberships);
        ReflectionTestUtils.setField(controller, "userRepo", users);
        ReflectionTestUtils.setField(controller, "voiceService", voice);
        User stale = new User(); stale.setId(2L); stale.setUsername("old"); stale.setStatus("ONLINE");
        User latest = new User(); latest.setId(2L); latest.setUsername("hi"); latest.setStatus("OFFLINE"); latest.setPassword("secret"); latest.setAvatarUrl("/new.png");
        User deleted = new User(); deleted.setId(3L); deleted.setStatus("ONLINE");
        Server server = new Server(); server.setId(77L); server.setOwner(stale); server.setMembers(new LinkedHashSet<>(List.of(stale, deleted)));
        ServerMember membership = new ServerMember(); membership.setUser(stale); membership.setRole("OWNER");
        when(servers.findById(77L)).thenReturn(Optional.of(server));
        when(servers.findAllByUserId(2L)).thenReturn(List.of(server));
        when(servers.existsById(77L)).thenReturn(true);
        when(memberships.findByServerId(77L)).thenReturn(List.of(membership));
        when(users.findById(2L)).thenReturn(Optional.of(latest));
        when(users.findById(3L)).thenReturn(Optional.empty());
        Server result = controller.getServerDetail(77L);
        assertEquals("OFFLINE", result.getOwner().getStatus());
        assertEquals(1, result.getMembers().size());
        User member = result.getMembers().iterator().next();
        assertEquals("hi", member.getUsername()); assertEquals("/new.png", member.getAvatarUrl()); assertNull(member.getPassword());
        assertEquals("ONLINE", stale.getStatus()); assertEquals("OFFLINE", latest.getStatus());
        verify(users, times(1)).findById(2L);
        List<?> details = (List<?>) controller.getServerMembers(77L).getBody();
        assertEquals("OFFLINE", ((Map<?, ?>) details.getFirst()).get("status"));
        voice.joinChannel(801L, latest);
        assertEquals("ONLINE", controller.getMyServers(2L).getFirst().getOwner().getStatus());
        assertEquals("OFFLINE", latest.getStatus());
        verify(servers, never()).save(any()); verify(users, never()).save(any());
    }
}
