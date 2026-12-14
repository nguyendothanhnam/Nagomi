package com.example.Nagomi.service;

import com.example.Nagomi.model.*;
import com.example.Nagomi.repository.*;
import com.example.Nagomi.util.JwtUtils;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import java.util.List;

@Service
public class ChatAccessService {
    private final UserRepository users;
    private final ChannelRepository channels;
    private final ServerMemberRepository members;

    public ChatAccessService(UserRepository users, ChannelRepository channels, ServerMemberRepository members) {
        this.users = users; this.channels = channels; this.members = members;
    }

    public Long identity(String authorization) {
        Long id = JwtUtils.extractUserId(authorization);
        if (id == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Phiên đăng nhập không hợp lệ.");
        return id;
    }

    public User user(Long id) {
        User source = users.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy người dùng."));
        User safe = new User(); safe.setId(source.getId()); safe.setUsername(source.getUsername());
        safe.setAvatarUrl(source.getAvatarUrl()); safe.setStatus(source.getStatus());
        return safe;
    }

    public Channel channel(Long id, Long userId) {
        Channel channel = channels.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy kênh."));
        if (!"TEXT".equals(channel.getType())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Đây không phải kênh văn bản.");
        if (channel.getServer() == null || !members.existsByServerIdAndUserId(channel.getServer().getId(), userId))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn không thuộc kênh này.");
        return channel;
    }

    public void privateMessage(PrivateMessage message, Long userId) {
        if (!userId.equals(message.getSenderId()) && !userId.equals(message.getReceiverId()))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Bạn không thuộc cuộc trò chuyện này.");
    }

    public List<User> channelMembers(Channel channel) {
        return members.findByServerId(channel.getServer().getId()).stream().map(ServerMember::getUser)
                .filter(java.util.Objects::nonNull).toList();
    }

    public boolean canPin(Channel channel, Long userId, Long senderId) {
        return userId.equals(senderId) || members.findByServerId(channel.getServer().getId()).stream()
                .anyMatch(m -> m.getUser() != null && userId.equals(m.getUser().getId())
                        && ("OWNER".equals(m.getRole()) || "ADMIN".equals(m.getRole())));
    }
}
