package com.example.Nagomi.controller;

import com.example.Nagomi.model.ChannelMusic;
import com.example.Nagomi.repository.ChannelMusicRepository;
import com.example.Nagomi.service.MusicAccessService;
import com.example.Nagomi.service.MusicPlaybackService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.util.UriUtils;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.springframework.test.web.servlet.setup.MockMvcBuilders.standaloneSetup;

class MusicUploadTests {
    @TempDir Path uploads;

    @Test void uploadedMp3UrlsSurviveUriValidationAndPreserveTheirFilenames() throws Exception {
        var upload = new FileUploadController(uploads);
        var repository = mock(ChannelMusicRepository.class);
        var access = mock(MusicAccessService.class);
        var playback = mock(MusicPlaybackService.class);
        var music = new ChannelMusicController(repository, access, playback);
        var member = new com.example.Nagomi.model.ServerMember();
        var user = new com.example.Nagomi.model.User(); user.setUsername("Uploader"); member.setUser(user);
        when(access.requireMember(10L, "Bearer test")).thenReturn(member);
        when(repository.save(any())).thenAnswer(call -> call.getArgument(0));
        for (var name : new String[]{"Baka Tomodachi.mp3", "Công Thức Ngọt Ngào (Beat).mp3", "Song #1 100% + demo.mp3"}) {
            byte[] bytes = new byte[]{73, 68, 51, 0, 1};
            var response = upload.uploadFile(new MockMultipartFile("file", name, "audio/mpeg", bytes));
            assertEquals(200, response.getStatusCode().value());
            String url = response.getBody();
            var uri = URI.create(url);
            assertNull(uri.getQuery()); assertNull(uri.getFragment());
            assertFalse(url.contains(" "));
            String storedName = UriUtils.decode(url.substring("/uploads/".length()), StandardCharsets.UTF_8);
            assertTrue(storedName.endsWith("_" + name));
            assertArrayEquals(bytes, Files.readAllBytes(uploads.resolve(storedName)));
            var input = new ChannelMusic(); input.setTitle(name); input.setUrl(url);
            assertEquals(url, music.addMusicToChannel(10L, input, "Bearer test").getUrl());
        }
        verify(repository, times(3)).save(any());
    }

    @Test void rejectedMusicSourceReturnsTheReasonInsteadOfAGenericConnectionError() throws Exception {
        var controller = new ChannelMusicController(mock(ChannelMusicRepository.class), mock(MusicAccessService.class), mock(MusicPlaybackService.class));
        standaloneSetup(controller).build().perform(post("/api/channels/10/music")
                        .contentType("application/json").content("{\"title\":\"Song\",\"url\":\"/uploads/file with spaces.mp3\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("Dùng file đã tải lên hoặc link âm thanh HTTP/HTTPS trực tiếp."));
    }
}
