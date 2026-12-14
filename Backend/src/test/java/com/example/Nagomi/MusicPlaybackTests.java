package com.example.Nagomi;

import com.example.Nagomi.controller.ChannelMusicController;
import com.example.Nagomi.dto.request.MusicControlRequest;
import com.example.Nagomi.dto.request.MusicSyncMessage;
import com.example.Nagomi.model.*;
import com.example.Nagomi.repository.*;
import com.example.Nagomi.service.*;
import com.example.Nagomi.util.JwtUtils;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.LongSupplier;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MusicPlaybackTests {
    ChannelMusicRepository repository;
    MusicAccessService access;
    VoiceService voice;
    MusicPlaybackService playback;
    ServerMember dj, listener;
    AtomicLong time;

    private ChannelMusic song(long id) {
        ChannelMusic song = new ChannelMusic();
        song.setId(id); song.setChannelId(101L); song.setTitle("Song " + id);
        song.setUrl("/uploads/" + id + ".mp3"); song.setDurationMs(10000L);
        return song;
    }

    private ServerMember member(long id) {
        User user = new User(); user.setId(id); user.setUsername("User " + id);
        ServerMember member = new ServerMember(); member.setUser(user); member.setRole("MEMBER");
        return member;
    }

    @BeforeEach
    void setUp() {
        repository = mock(ChannelMusicRepository.class);
        access = mock(MusicAccessService.class);
        voice = new VoiceService();
        playback = new MusicPlaybackService(repository, access, voice, mock(SimpMessagingTemplate.class));
        time = new AtomicLong(100000);
        ReflectionTestUtils.setField(playback, "now", (LongSupplier) time::get);
        when(repository.findByChannelId(101L)).thenAnswer(invocation -> List.of(song(1), song(2)));
        dj = member(1); listener = member(2);
        voice.joinChannel(101L, dj.getUser()); voice.joinChannel(101L, listener.getUser());
    }

    private MusicControlRequest command(String action) {
        MusicControlRequest request = new MusicControlRequest(); request.setAction(action);
        request.setRevision(playback.state(101L).getRevision());
        return request;
    }

    private MusicSyncMessage play(long id) {
        var request = command("PLAY"); request.setMusicId(id);
        return playback.control(101L, dj, request);
    }

    @Test
    void lateListenerGetsElapsedTimeWithoutChangingRevision() {
        var initial = play(1);
        time.addAndGet(5000);
        var snapshot = playback.state(101L);
        assertEquals(5000, snapshot.getPosition());
        assertEquals(initial.getRevision(), snapshot.getRevision());
        assertEquals(105000, snapshot.getServerTime());
    }

    @Test
    void backendAdvancesWithoutAnyClientEndedEventAndStopsAtQueueEnd() {
        play(1);
        time.addAndGet(11000); playback.tick();
        assertEquals(2L, playback.state(101L).getMusicId());
        time.addAndGet(11000); playback.tick();
        assertFalse(playback.state(101L).isPlaying());
        assertEquals(10000, playback.state(101L).getPosition());
        playback.tick();
        assertEquals(2L, playback.state(101L).getMusicId());
    }

    @Test
    void staleConcurrentCommandCannotOverwriteNewerPlayback() {
        play(1);
        var oldPause = command("PAUSE");
        playback.control(101L, dj, command("NEXT"));
        var error = assertThrows(ResponseStatusException.class, () -> playback.control(101L, listener, oldPause));
        assertEquals(409, error.getStatusCode().value());
        assertEquals(2L, playback.state(101L).getMusicId());
        assertTrue(playback.state(101L).isPlaying());
    }

    @Test
    void djModeBlocksListenersButAllowsAdminAndReassignsOnDisconnect() {
        play(1);
        var lock = command("DJ_MODE"); lock.setDjOnly(true); playback.control(101L, dj, lock);
        var pause = command("PAUSE");
        assertEquals(403, assertThrows(ResponseStatusException.class,
                () -> playback.control(101L, listener, pause)).getStatusCode().value());
        assertThrows(ResponseStatusException.class, () -> playback.requireLibraryControl(101L, listener));
        var duration = command("DURATION"); duration.setMusicId(1L); duration.setDuration(1L);
        assertEquals(403, assertThrows(ResponseStatusException.class,
                () -> playback.control(101L, listener, duration)).getStatusCode().value());
        when(access.isAdmin(listener)).thenReturn(true);
        playback.control(101L, listener, pause);
        assertFalse(playback.state(101L).isPlaying());
        voice.leaveChannel(101L, 1L); playback.tick();
        assertEquals(2L, playback.state(101L).getDjId());
        voice.leaveChannel(101L, 2L); playback.tick();
        voice.joinChannel(101L, dj.getUser()); playback.tick();
        assertEquals(1L, playback.state(101L).getDjId());
    }

    @Test
    void nonParticipantCannotControlEvenWithServerMembership() {
        voice.leaveChannel(101L, 2L);
        assertEquals(403, assertThrows(ResponseStatusException.class,
                () -> playback.control(101L, listener, command("NEXT"))).getStatusCode().value());
    }

    @Test
    void seekWhilePausedAndLoopTogglePreserveTransport() {
        play(1); time.addAndGet(2000);
        playback.control(101L, dj, command("PAUSE"));
        var seek = command("SEEK"); seek.setPosition(5000L); playback.control(101L, dj, seek);
        time.addAndGet(30000);
        var loop = command("LOOP"); loop.setLoop(true); playback.control(101L, dj, loop);
        assertFalse(playback.state(101L).isPlaying()); assertTrue(playback.state(101L).isLoop());
        assertEquals(5000L, playback.state(101L).getPosition());
        seek = command("SEEK"); seek.setPosition(-500L); playback.control(101L, dj, seek);
        assertEquals(0, playback.state(101L).getPosition());
    }

    @Test
    void reorderingControlsNextTrackAndRepeatAllWraps() {
        play(2);
        var reorder = command("REORDER"); reorder.setQueue(List.of(2L, 1L)); playback.control(101L, dj, reorder);
        var repeat = command("REPEAT_ALL"); repeat.setRepeatAll(true); playback.control(101L, dj, repeat);
        time.addAndGet(11000); playback.tick(); assertEquals(1L, playback.state(101L).getMusicId());
        time.addAndGet(11000); playback.tick(); assertEquals(2L, playback.state(101L).getMusicId());
        var bad = command("REORDER"); bad.setQueue(List.of(1L, 1L));
        assertThrows(ResponseStatusException.class, () -> playback.control(101L, dj, bad));
        assertEquals(List.of(2L, 1L), playback.state(101L).getQueue());
    }

    @Test
    void libraryRefreshKeepsOrderAndDeletingCurrentSelectsSuccessor() {
        play(1);
        when(repository.findByChannelId(101L)).thenReturn(List.of(song(2)));
        playback.refreshLibrary(101L);
        assertEquals(2L, playback.state(101L).getMusicId());
        assertTrue(playback.state(101L).isPlaying());
        when(repository.findByChannelId(101L)).thenReturn(List.of());
        playback.refreshLibrary(101L);
        assertNull(playback.state(101L).getUrl()); assertFalse(playback.state(101L).isPlaying());
    }

    @Test
    void durationReportsAreBoundToCurrentTrackAndRevision() {
        ChannelMusic unknown = song(1); unknown.setDurationMs(null);
        when(repository.findByChannelId(101L)).thenReturn(List.of(unknown, song(2)));
        play(1);
        var duration = command("DURATION"); duration.setMusicId(1L); duration.setDuration(15000L);
        playback.control(101L, listener, duration);
        assertEquals(15000, playback.state(101L).getDuration());
        verify(repository).save(unknown);
        playback.control(101L, dj, command("NEXT"));
        playback.control(101L, listener, duration);
        assertEquals(10000, playback.state(101L).getDuration());
    }

    @Test
    void emptyRoomPausesAndLoopDoesNotAdvanceTrack() {
        play(1);
        var loop = command("LOOP"); loop.setLoop(true); playback.control(101L, dj, loop);
        time.addAndGet(25000); playback.tick();
        assertEquals(1L, playback.state(101L).getMusicId()); assertEquals(5000, playback.state(101L).getPosition());
        voice.leaveChannel(101L, 1L); voice.leaveChannel(101L, 2L); playback.tick();
        time.addAndGet(3000);
        assertFalse(playback.state(101L).isPlaying()); assertEquals(5000, playback.state(101L).getPosition());
    }

    @Test
    void deletingSongFromAnotherChannelCannotDeleteIt() {
        var controller = new ChannelMusicController(repository, access, playback);
        when(access.requireMember(101L, "Bearer token")).thenReturn(dj);
        ChannelMusic other = song(9); other.setChannelId(999L);
        when(repository.findById(9L)).thenReturn(Optional.of(other));
        assertEquals(404, assertThrows(ResponseStatusException.class,
                () -> controller.deleteMusic(101L, 9L, "Bearer token")).getStatusCode().value());
        verify(repository, never()).deleteById(anyLong());
    }

    @Test
    void accessChecksSignedIdentityAndServerMembership() {
        var channels = mock(ChannelRepository.class); var members = mock(ServerMemberRepository.class);
        var gate = new MusicAccessService(channels, members);
        Server server = new Server(); server.setId(10L);
        Channel channel = new Channel(); channel.setServer(server);
        when(channels.findById(101L)).thenReturn(Optional.of(channel));
        when(members.findByServerId(10L)).thenReturn(List.of(dj));
        assertEquals(401, assertThrows(ResponseStatusException.class,
                () -> gate.requireMember(101L, null)).getStatusCode().value());
        assertEquals(401, assertThrows(ResponseStatusException.class,
                () -> gate.requireMember(101L, "Bearer forged")).getStatusCode().value());
        assertEquals(dj, gate.requireMember(101L, "Bearer " + JwtUtils.generateJwtToken(1L, "dj")));
        assertEquals(403, assertThrows(ResponseStatusException.class,
                () -> gate.requireMember(101L, "Bearer " + JwtUtils.generateJwtToken(2L, "listener"))).getStatusCode().value());
    }
}
