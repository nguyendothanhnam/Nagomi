package com.example.Nagomi.controller;

import com.example.Nagomi.dto.request.MusicControlRequest;
import com.example.Nagomi.dto.request.MusicSyncMessage;
import com.example.Nagomi.model.ChannelMusic;
import com.example.Nagomi.repository.ChannelMusicRepository;
import com.example.Nagomi.service.MusicAccessService;
import com.example.Nagomi.service.MusicPlaybackService;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/channels")
public class ChannelMusicController {
    private final ChannelMusicRepository repository;
    private final MusicAccessService access;
    private final MusicPlaybackService playback;

    public ChannelMusicController(ChannelMusicRepository repository, MusicAccessService access, MusicPlaybackService playback) {
        this.repository = repository;
        this.access = access;
        this.playback = playback;
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> musicRequestFailed(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(Map.of("detail",
                error.getReason() == null ? "Không thể thực hiện yêu cầu nhạc." : error.getReason()));
    }

    @GetMapping("/{channelId}/music")
    public List<ChannelMusic> getChannelPlaylist(@PathVariable Long channelId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        access.requireMember(channelId, authorization);
        return repository.findByChannelId(channelId);
    }

    @GetMapping("/{channelId}/music/state")
    public MusicSyncMessage state(@PathVariable Long channelId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        var member = access.requireMember(channelId, authorization);
        var state = playback.state(channelId);
        state.setAdministrator(access.isAdmin(member));
        return state;
    }

    @PostMapping("/{channelId}/music/control")
    public MusicSyncMessage control(@PathVariable Long channelId, @RequestBody MusicControlRequest request,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        return playback.control(channelId, access.requireMember(channelId, authorization), request);
    }

    @PostMapping("/{channelId}/music")
    public ChannelMusic addMusicToChannel(@PathVariable Long channelId, @RequestBody ChannelMusic input,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        var member = access.requireMember(channelId, authorization);
        validate(input);
        synchronized (playback) {
            playback.requireLibraryControl(channelId, member);
            ChannelMusic music = new ChannelMusic();
            music.setChannelId(channelId);
            music.setTitle(input.getTitle().trim());
            music.setUrl(input.getUrl().trim());
            music.setUploadedBy(member.getUser().getUsername());
            ChannelMusic saved = repository.save(music);
            playback.refreshLibrary(channelId);
            return saved;
        }
    }

    @PutMapping("/{channelId}/music/{musicId}")
    public ChannelMusic updateChannelMusic(@PathVariable Long channelId, @PathVariable Long musicId,
            @RequestBody ChannelMusic changes, @RequestHeader(value = "Authorization", required = false) String authorization) {
        var member = access.requireMember(channelId, authorization);
        validate(changes);
        synchronized (playback) {
            playback.requireLibraryControl(channelId, member);
            ChannelMusic music = find(channelId, musicId);
            if (!music.getUrl().equals(changes.getUrl().trim())) music.setDurationMs(null);
            music.setTitle(changes.getTitle().trim());
            music.setUrl(changes.getUrl().trim());
            ChannelMusic saved = repository.save(music);
            playback.refreshLibrary(channelId);
            return saved;
        }
    }

    @DeleteMapping("/{channelId}/music/{musicId}")
    public ResponseEntity<Boolean> deleteMusic(@PathVariable Long channelId, @PathVariable Long musicId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        var member = access.requireMember(channelId, authorization);
        synchronized (playback) {
            playback.requireLibraryControl(channelId, member);
            find(channelId, musicId);
            repository.deleteById(musicId);
            playback.refreshLibrary(channelId);
            return ResponseEntity.ok(true);
        }
    }

    private ChannelMusic find(Long channelId, Long musicId) {
        return repository.findById(musicId).filter(m -> channelId.equals(m.getChannelId()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy bài hát trong kênh."));
    }

    private void validate(ChannelMusic input) {
        if (input.getTitle() == null || input.getTitle().isBlank() || input.getTitle().length() > 200
                || input.getUrl() == null || input.getUrl().isBlank() || input.getUrl().length() > 4096)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Nhập tên bài hát và nguồn âm thanh hợp lệ.");
        String url = input.getUrl().trim();
        try {
            URI source = URI.create(url);
            boolean upload = url.startsWith("/uploads/") && !source.getPath().contains("..") && !source.getPath().contains("\\")
                    && source.getQuery() == null && source.getFragment() == null;
            boolean remote = ("https".equalsIgnoreCase(source.getScheme()) || "http".equalsIgnoreCase(source.getScheme()))
                    && source.getHost() != null && source.getUserInfo() == null;
            if (!upload && !remote) throw new IllegalArgumentException();
            if (remote && (source.getPath().toLowerCase().matches(".*\\.html?$")
                    || source.getHost().toLowerCase().matches("(^|.*\\.)zingmp3\\.vn"))) throw new IllegalArgumentException();
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Dùng file đã tải lên hoặc link âm thanh HTTP/HTTPS trực tiếp.");
        }
    }
}
