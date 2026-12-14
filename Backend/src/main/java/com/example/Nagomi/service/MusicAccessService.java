package com.example.Nagomi.service;

import com.example.Nagomi.model.ServerMember;
import com.example.Nagomi.repository.ChannelRepository;
import com.example.Nagomi.repository.ServerMemberRepository;
import com.example.Nagomi.util.JwtUtils;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class MusicAccessService {
    private final ChannelRepository channels;
    private final ServerMemberRepository members;

    public MusicAccessService(ChannelRepository channels, ServerMemberRepository members) {
        this.channels = channels;
        this.members = members;
    }

    public ServerMember requireMember(Long channelId, String authorization) {
        Long userId = JwtUtils.extractUserId(authorization);
        if (userId == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Phiên đăng nhập không hợp lệ.");
        var channel = channels.findById(channelId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy kênh."));
        if (channel.getServer() == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return members.findByServerId(channel.getServer().getId()).stream()
                .filter(member -> member.getUser() != null && userId.equals(member.getUser().getId()))
                .findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn không thuộc máy chủ này."));
    }

    public boolean isAdmin(ServerMember member) {
        return "OWNER".equals(member.getRole()) || "ADMIN".equals(member.getRole());
    }
}
