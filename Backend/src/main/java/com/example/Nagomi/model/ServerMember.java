package com.example.Nagomi.model;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class ServerMember {
    private Long id;

    private Server server;

    private User user;

    private String role; // "OWNER", "MEMBER"
    // Null giữ hành vi cũ cho quản trị viên; chủ nhóm có thể cấp/thu hồi riêng quyền tạo link.
    private Boolean canCreateInviteLink;

    private LocalDateTime joinedAt = LocalDateTime.now();
}
