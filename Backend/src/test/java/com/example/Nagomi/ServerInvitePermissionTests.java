package com.example.Nagomi;

import com.example.Nagomi.controller.ServerController;
import com.example.Nagomi.model.*;
import com.example.Nagomi.repository.*;
import com.example.Nagomi.util.JwtUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ServerInvitePermissionTests {
    ServerController controller;
    ServerRepository servers;
    ServerMemberRepository memberships;
    SimpMessagingTemplate events;
    ServerMember member, admin;
    String token(long id) { return "Bearer " + JwtUtils.generateJwtToken(id, "user"); }
    User user(long id) { User user = new User(); user.setId(id); return user; }
    @BeforeEach
    void setup() {
        controller = new ServerController(); servers = mock(ServerRepository.class); memberships = mock(ServerMemberRepository.class); events = mock(SimpMessagingTemplate.class);
        ReflectionTestUtils.setField(controller, "serverRepo", servers); ReflectionTestUtils.setField(controller, "memberRepo", memberships); ReflectionTestUtils.setField(controller, "messagingTemplate", events);
        Server server = new Server(); server.setId(77L); server.setOwner(user(1L)); server.setInviteCode("Nagomi-25282A97");
        member = new ServerMember(); member.setId(10L); member.setServer(server); member.setUser(user(2L)); member.setRole("MEMBER");
        admin = new ServerMember(); admin.setId(11L); admin.setServer(server); admin.setUser(user(3L)); admin.setRole("ADMIN");
        when(servers.findById(77L)).thenReturn(Optional.of(server)); when(memberships.findByServerId(77L)).thenReturn(List.of(member, admin));
    }
    @Test
    void httpEndpointBindsIdsAndBooleanQueryParameter() throws Exception {
        var http = MockMvcBuilders.standaloneSetup(controller).build();
        http.perform(put("/api/servers/77/members/2/invite-permission")
                .header("Authorization", token(1L)).param("allowed", "true"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.canCreateInviteLink").value(true));
        assertEquals(Boolean.TRUE, member.getCanCreateInviteLink());
        http.perform(put("/api/servers/77/members/2/invite-permission")
                .header("Authorization", token(1L)).param("allowed", "false"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.canCreateInviteLink").value(false));
        assertEquals(Boolean.FALSE, member.getCanCreateInviteLink());
        http.perform(put("/api/servers/77/members/2/invite-permission")
                .header("Authorization", token(1L))).andExpect(status().isBadRequest());
    }
    @Test
    void ownerCanGrantAndRevokeLinkPermissionWithoutChangingRole() {
        assertEquals(403, controller.getInviteLink(77L, token(2L)).getStatusCode().value());
        assertEquals(200, controller.updateInvitePermission(77L, 2L, true, token(1L)).getStatusCode().value());
        assertEquals("MEMBER", member.getRole()); assertEquals(Boolean.TRUE, member.getCanCreateInviteLink());
        assertEquals(200, controller.getInviteLink(77L, token(2L)).getStatusCode().value());
        assertEquals(true, ((Map<?, ?>) controller.getMyPermissions(77L, token(2L)).getBody()).get("canCreateInviteLink"));
        verify(events).convertAndSend(eq("/topic/server.permissions.2"), any(Object.class));
        assertEquals(200, controller.updateInvitePermission(77L, 2L, false, token(1L)).getStatusCode().value());
        assertEquals(403, controller.getInviteLink(77L, token(2L)).getStatusCode().value());
        verify(memberships, times(2)).save(member);
    }
    @Test
    void grantingLinksDoesNotGrantOtherAdministrativeActions() {
        controller.updateInvitePermission(77L, 2L, true, token(1L));
        assertEquals(403, controller.updateMemberRole(77L, 3L, token(2L), "MEMBER").getStatusCode().value());
        assertEquals(403, controller.deleteServer(77L, token(2L)).getStatusCode().value());
    }
    @Test
    void onlyOwnerMayManagePermissionsAndOnlyExistingMembersAreTargets() {
        assertEquals(401, controller.updateInvitePermission(77L, 2L, true, null).getStatusCode().value());
        assertEquals(403, controller.updateInvitePermission(77L, 2L, true, token(3L)).getStatusCode().value());
        assertEquals(400, controller.updateInvitePermission(77L, 1L, false, token(1L)).getStatusCode().value());
        assertEquals(404, controller.updateInvitePermission(77L, 999L, true, token(1L)).getStatusCode().value());
        assertEquals(403, controller.getMyPermissions(77L, token(999L)).getStatusCode().value());
        verify(memberships, never()).save(any()); verifyNoInteractions(events);
    }
    @Test
    void legacyAdminsKeepAccessUntilOwnerExplicitlyRevokesIt() {
        assertEquals(200, controller.getInviteLink(77L, token(3L)).getStatusCode().value());
        controller.updateInvitePermission(77L, 3L, false, token(1L));
        assertEquals("ADMIN", admin.getRole());
        assertEquals(403, controller.getInviteLink(77L, token(3L)).getStatusCode().value());
        assertEquals(200, controller.getInviteLink(77L, token(1L)).getStatusCode().value());
    }
}
