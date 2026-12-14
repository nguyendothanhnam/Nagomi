package com.example.Nagomi.dto.request;

public record ChatSendRequest(String content, String type, Integer duration, Long replyToId) {}
