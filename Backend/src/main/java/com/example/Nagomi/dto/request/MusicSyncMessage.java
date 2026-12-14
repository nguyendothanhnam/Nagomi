package com.example.Nagomi.dto.request;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class MusicSyncMessage {
    private String url;
    private String title;
    private long position;  // Quan trọng: Để người mới nhảy đúng giây
    private boolean isPlaying;
    private boolean loop;
    private Long musicId;
    private long duration;
    private long revision;
    private long transportRevision;
    private long serverTime;
    private Long djId;
    private boolean djOnly;
    private boolean repeatAll;
    private Boolean administrator;
    private java.util.List<Long> queue = java.util.List.of();
}
