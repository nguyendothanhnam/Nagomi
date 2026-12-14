package com.example.Nagomi.service;

import com.example.Nagomi.dto.request.MusicControlRequest;
import com.example.Nagomi.dto.request.MusicSyncMessage;
import com.example.Nagomi.model.ChannelMusic;
import com.example.Nagomi.model.ServerMember;
import com.example.Nagomi.repository.ChannelMusicRepository;
import org.springframework.http.HttpStatus;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;
import java.util.function.LongSupplier;

/** The server owns queue order, playback time and track transitions. Times are milliseconds. */
@Service
public class MusicPlaybackService {
    private static class Room {
        List<ChannelMusic> tracks = new ArrayList<>();
        Long musicId, djId;
        long position, updatedAt, revision, transportRevision, duration;
        boolean playing, loop, djOnly, repeatAll;
    }
    private final Map<Long, Room> rooms = new HashMap<>();
    private final ChannelMusicRepository repository;
    private final MusicAccessService access;
    private final VoiceService voice;
    private final SimpMessagingTemplate messaging;
    private LongSupplier now = System::currentTimeMillis;

    public MusicPlaybackService(ChannelMusicRepository repository, MusicAccessService access,
                                VoiceService voice, SimpMessagingTemplate messaging) {
        this.repository = repository;
        this.access = access;
        this.voice = voice;
        this.messaging = messaging;
    }

    private Room room(Long channelId) {
        return rooms.computeIfAbsent(channelId, id -> {
            Room room = new Room();
            room.tracks = new ArrayList<>(repository.findByChannelId(id));
            room.updatedAt = now.getAsLong();
            return room;
        });
    }

    private long position(Room room) {
        long value = room.position + (room.playing ? Math.max(0, now.getAsLong() - room.updatedAt) : 0);
        return room.loop && room.duration > 0 ? value % room.duration : value;
    }

    private ChannelMusic track(Room room) {
        return room.tracks.stream().filter(t -> Objects.equals(t.getId(), room.musicId)).findFirst().orElse(null);
    }

    private void select(Room room, ChannelMusic track) {
        room.musicId = track.getId();
        room.duration = track.getDurationMs() == null ? 0 : track.getDurationMs();
        room.position = 0;
        room.updatedAt = now.getAsLong();
        room.playing = true;
    }

    private void advance(Room room, int direction, boolean automatic) {
        if (room.tracks.isEmpty()) { room.musicId = null; room.playing = false; return; }
        int current = -1;
        for (int i = 0; i < room.tracks.size(); i++) if (Objects.equals(room.tracks.get(i).getId(), room.musicId)) current = i;
        if (automatic && current == room.tracks.size() - 1 && !room.repeatAll) {
            room.position = room.duration;
            room.updatedAt = now.getAsLong();
            room.playing = false;
        } else select(room, room.tracks.get(current < 0 ? 0 : Math.floorMod(current + direction, room.tracks.size())));
    }

    private void requireControl(Room room, ServerMember member) {
        if (room.djOnly && !Objects.equals(room.djId, member.getUser().getId()) && !access.isAdmin(member))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chỉ DJ hoặc quản trị viên được điều khiển nhạc.");
    }

    public synchronized void requireLibraryControl(Long channelId, ServerMember member) {
        requireControl(room(channelId), member);
    }

    public synchronized MusicSyncMessage state(Long channelId) { return snapshot(room(channelId)); }

    private MusicSyncMessage snapshot(Room room) {
        MusicSyncMessage result = new MusicSyncMessage();
        ChannelMusic track = track(room);
        result.setMusicId(room.musicId);
        result.setUrl(track == null ? null : track.getUrl());
        result.setTitle(track == null ? null : track.getTitle());
        result.setPosition(position(room));
        result.setDuration(room.duration);
        result.setPlaying(room.playing);
        result.setLoop(room.loop);
        result.setRevision(room.revision);
        result.setTransportRevision(room.transportRevision);
        result.setServerTime(now.getAsLong());
        result.setDjId(room.djId);
        result.setDjOnly(room.djOnly);
        result.setRepeatAll(room.repeatAll);
        result.setQueue(room.tracks.stream().map(ChannelMusic::getId).toList());
        return result;
    }

    private MusicSyncMessage publish(Long channelId, Room room) {
        MusicSyncMessage state = snapshot(room);
        messaging.convertAndSend("/topic/music.sync." + channelId, state);
        return state;
    }

    public synchronized MusicSyncMessage control(Long channelId, ServerMember member, MusicControlRequest request) {
        Room room = room(channelId);
        Long userId = member.getUser().getId();
        if (voice.getMembers(channelId).stream().noneMatch(user -> userId.equals(user.getId())))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Hãy tham gia kênh thoại trước.");
        String action = Objects.requireNonNullElse(request.getAction(), "");
        if ("REQUEST_SYNC".equals(action)) return snapshot(room);
        requireControl(room, member);
        if ("DURATION".equals(action)) {
            if (!Objects.equals(room.musicId, request.getMusicId()) || !Objects.equals(room.revision, request.getRevision())
                    || room.duration > 0) return snapshot(room);
            if (request.getDuration() == null || request.getDuration() <= 0 || request.getDuration() > 86_400_000)
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Thời lượng không hợp lệ.");
            room.duration = request.getDuration();
            ChannelMusic track = track(room);
            if (track != null) { track.setDurationMs(room.duration); repository.save(track); }
            room.revision++;
            return publish(channelId, room);
        }
        if (request.getRevision() == null || request.getRevision() != room.revision)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Trạng thái nhạc đã thay đổi. Hãy thử lại.");
        // Validate before touching the room so rejected commands cannot change playback.
        if (!Set.of("PLAY", "PAUSE", "SEEK", "LOOP", "NEXT", "PREVIOUS", "DJ_MODE", "REPEAT_ALL", "REORDER", "SHUFFLE").contains(action))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Lệnh nhạc không hợp lệ.");
        ChannelMusic selected = null;
        if ("PLAY".equals(action)) {
            Long id = request.getMusicId() == null ? room.musicId : request.getMusicId();
            selected = room.tracks.stream().filter(t -> Objects.equals(t.getId(), id)).findFirst()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Bài hát không thuộc hàng đợi."));
        }
        if ("SEEK".equals(action) && (request.getPosition() == null || room.musicId == null))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vị trí tua không hợp lệ.");
        if ("DJ_MODE".equals(action) && room.djId != null && !userId.equals(room.djId) && !access.isAdmin(member))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Chỉ DJ hoặc quản trị viên được đổi chế độ.");
        if ("REORDER".equals(action) && (request.getQueue() == null || request.getQueue().size() != room.tracks.size()
                || !new HashSet<>(request.getQueue()).equals(new HashSet<>(room.tracks.stream().map(ChannelMusic::getId).toList()))))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Hàng đợi không hợp lệ.");
        room.position = position(room);
        room.updatedAt = now.getAsLong();
        if (room.djId == null) room.djId = userId;
        switch (action) {
            case "PLAY" -> {
                if (!Objects.equals(room.musicId, selected.getId()) || (room.duration > 0 && room.position >= room.duration)) select(room, selected);
                room.playing = true;
            }
            case "PAUSE" -> room.playing = false;
            case "SEEK" -> room.position = Math.max(0, room.duration > 0 ? Math.min(room.duration, request.getPosition()) : request.getPosition());
            case "LOOP" -> room.loop = Boolean.TRUE.equals(request.getLoop());
            case "NEXT" -> advance(room, 1, false);
            case "PREVIOUS" -> advance(room, -1, false);
            case "DJ_MODE" -> room.djOnly = Boolean.TRUE.equals(request.getDjOnly());
            case "REPEAT_ALL" -> room.repeatAll = Boolean.TRUE.equals(request.getRepeatAll());
            case "SHUFFLE" -> Collections.shuffle(room.tracks);
            case "REORDER" -> {
                Map<Long, ChannelMusic> tracks = new HashMap<>();
                room.tracks.forEach(t -> tracks.put(t.getId(), t));
                room.tracks = new ArrayList<>(request.getQueue().stream().map(tracks::get).toList());
            }
        }
        if (Set.of("PLAY", "PAUSE", "SEEK", "NEXT", "PREVIOUS").contains(action)) room.transportRevision++;
        room.revision++;
        return publish(channelId, room);
    }

    public synchronized void refreshLibrary(Long channelId) {
        Room room = room(channelId);
        List<ChannelMusic> fresh = repository.findByChannelId(channelId);
        Map<Long, ChannelMusic> byId = new LinkedHashMap<>();
        fresh.forEach(t -> byId.put(t.getId(), t));
        List<ChannelMusic> ordered = new ArrayList<>();
        for (ChannelMusic old : room.tracks) { ChannelMusic replacement = byId.remove(old.getId()); if (replacement != null) ordered.add(replacement); }
        ordered.addAll(byId.values());
        ChannelMusic previous = track(room);
        int previousIndex = room.tracks.indexOf(previous);
        room.tracks = ordered;
        if (room.musicId != null && track(room) == null) {
            room.transportRevision++;
            boolean wasPlaying = room.playing;
            if (ordered.isEmpty()) { room.musicId = null; room.duration = 0; room.position = 0; room.playing = false; }
            else { select(room, ordered.get(Math.min(Math.max(0, previousIndex), ordered.size() - 1))); room.playing = wasPlaying; }
        } else if (previous != null && !Objects.equals(previous.getUrl(), track(room).getUrl())) {
            room.transportRevision++;
            boolean wasPlaying = room.playing;
            select(room, track(room));
            room.playing = wasPlaying;
        }
        room.revision++;
        messaging.convertAndSend("/topic/music." + channelId, (Object) Map.of("action", "REFRESH_LIST"));
        publish(channelId, room);
    }

    @Scheduled(fixedDelay = 1000)
    public synchronized void tick() {
        for (var entry : rooms.entrySet()) {
            Room room = entry.getValue();
            var members = new ArrayList<>(voice.getMembers(entry.getKey()));
            boolean changed = false;
            if ((room.djId != null && members.stream().noneMatch(u -> room.djId.equals(u.getId())))
                    || (room.djOnly && room.djId == null && !members.isEmpty())) {
                room.djId = members.stream().map(u -> u.getId()).min(Long::compareTo).orElse(null);
                changed = true;
            }
            if (members.isEmpty() && room.playing) {
                room.transportRevision++;
                room.position = position(room); room.updatedAt = now.getAsLong(); room.playing = false; changed = true;
            } else if (room.playing && !room.loop && room.duration > 0 && position(room) >= room.duration) {
                room.transportRevision++;
                advance(room, 1, true); changed = true;
            }
            if (changed) { room.revision++; publish(entry.getKey(), room); }
        }
    }
}
