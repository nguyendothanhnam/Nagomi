package com.example.Nagomi.controller;

import com.example.Nagomi.model.ChannelMessage;
import com.example.Nagomi.model.PrivateMessage;
import com.example.Nagomi.repository.ChannelMessageRepository;
import com.example.Nagomi.repository.PrivateMessageRepository;
import com.example.Nagomi.util.JwtUtils;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.messaging.handler.annotation.MessageMapping;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;

@Controller
public class ChatController {

    @Autowired
    private PrivateMessageRepository msgRepo;
    @Autowired private SimpMessagingTemplate messagingTemplate;
    @Autowired private ChannelMessageRepository channelMsgRepo;// Công cụ gửi tin
    @Autowired private ObjectMapper objectMapper;
    @Autowired private com.example.Nagomi.service.ChatAccessService chatAccess;
    @Autowired private com.example.Nagomi.service.ChatMessageService chatService;
    @Autowired private com.example.Nagomi.service.ChatInboxService inbox;

    // Client gửi tới: /app/private-message
    @MessageMapping("/private-message")
    public void sendPrivateMessage(@Payload PrivateMessage message, org.springframework.messaging.simp.SimpMessageHeaderAccessor headers) {
        chatService.sendPrivate(chatAccess.identity(headers.getFirstNativeHeader("Authorization")), message.getReceiverId(),
                new com.example.Nagomi.dto.request.ChatSendRequest(message.getContent(), message.getType(), message.getDuration(), message.getReplyToId()));
    }

    @GetMapping("/api/messages/{senderId}/{receiverId}")
    @ResponseBody
    public List<PrivateMessage> getChatHistory(@PathVariable Long senderId, @PathVariable Long receiverId,
            @RequestHeader(value="Authorization",required=false) String authorization) {
        Long user = chatAccess.identity(authorization);
        if (!user.equals(senderId) && !user.equals(receiverId)) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN);
        return chatService.privatePage(user, user.equals(senderId)?receiverId:senderId, null, 50,
                new com.example.Nagomi.service.ChatMessageService.Filters(null,null,null,null,false)).items();
    }

    @GetMapping("/api/channels/{channelId}/messages")
    @ResponseBody
    public List<ChannelMessage> getChannelHistory(@PathVariable Long channelId,
            @RequestHeader(value="Authorization",required=false) String authorization) {
        return chatService.channelPage(chatAccess.identity(authorization), channelId, null, 50,
                new com.example.Nagomi.service.ChatMessageService.Filters(null,null,null,null,false)).items();
    }

    @MessageMapping("/channel-message")
    public void sendChannelMessage(@Payload ChannelMessage message, org.springframework.messaging.simp.SimpMessageHeaderAccessor headers) {
        chatService.sendChannel(chatAccess.identity(headers.getFirstNativeHeader("Authorization")), message.getChannel().getId(),
                new com.example.Nagomi.dto.request.ChatSendRequest(message.getContent(), message.getType(), message.getDuration(), message.getReplyToId()));
    }

    @PutMapping("/api/messages/private/{messageId}")
    @ResponseBody
    public ResponseEntity<?> editPrivateMessage(@PathVariable Long messageId, @RequestParam String content,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Long userId = JwtUtils.extractUserId(authorization);
        PrivateMessage message = msgRepo.findById(messageId).orElse(null);
        if (userId == null) return ResponseEntity.status(401).body("Phiên đăng nhập không hợp lệ.");
        if (message == null) return ResponseEntity.notFound().build();
        if (!message.getSenderId().equals(userId)) return ResponseEntity.status(403).body("Bạn chỉ có thể sửa tin nhắn của mình.");
        if (!"TEXT".equals(message.getType())) return ResponseEntity.badRequest().body("Chỉ hỗ trợ sửa tin nhắn văn bản.");
        chatService.validate(new com.example.Nagomi.dto.request.ChatSendRequest(content,"TEXT",null,null));
        return publishPrivateUpdate(msgRepo.patch(messageId, Map.of("content",content.trim(),"edited",true)), "UPDATE");
    }

    @DeleteMapping("/api/messages/private/{messageId}")
    @ResponseBody
    public ResponseEntity<?> deletePrivateMessage(@PathVariable Long messageId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Long userId = JwtUtils.extractUserId(authorization);
        PrivateMessage message = msgRepo.findById(messageId).orElse(null);
        if (userId == null) return ResponseEntity.status(401).body("Phiên đăng nhập không hợp lệ.");
        if (message == null) return ResponseEntity.notFound().build();
        if (!message.getSenderId().equals(userId)) return ResponseEntity.status(403).body("Bạn chỉ có thể xóa tin nhắn của mình.");
        // Chỉ thông báo xóa sau khi dữ liệu đã được xóa thành công.
        msgRepo.delete(message);
        inbox.changed(message);
        Map<String, Object> deleted = Map.of("action", "DELETE", "id", messageId);
        messagingTemplate.convertAndSend("/topic/private/" + message.getSenderId(), (Object) deleted);
        messagingTemplate.convertAndSend("/topic/private/" + message.getReceiverId(), (Object) deleted);
        return ResponseEntity.ok().build();
    }

    @PutMapping("/api/messages/private/{messageId}/pin")
    @ResponseBody
    public ResponseEntity<?> togglePrivatePin(@PathVariable Long messageId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Long userId = JwtUtils.extractUserId(authorization);
        PrivateMessage message = msgRepo.findById(messageId).orElse(null);
        if (userId == null) return ResponseEntity.status(401).body("Phiên đăng nhập không hợp lệ.");
        if (message == null) return ResponseEntity.notFound().build();
        if (!message.getSenderId().equals(userId) && !message.getReceiverId().equals(userId)) return ResponseEntity.status(403).body("Bạn chỉ có thể ghim tin nhắn của mình.");
        return publishPrivateUpdate(msgRepo.togglePin(messageId), "UPDATE");
    }

    @PutMapping("/api/messages/private/{messageId}/reaction")
    @ResponseBody
    public ResponseEntity<?> togglePrivateReaction(@PathVariable Long messageId, @RequestParam String emoji,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Long userId = JwtUtils.extractUserId(authorization);
        PrivateMessage message = msgRepo.findById(messageId).orElse(null);
        if (userId == null) return ResponseEntity.status(401).body("Phiên đăng nhập không hợp lệ.");
        if (message == null) return ResponseEntity.notFound().build();
        if (!userId.equals(message.getSenderId()) && !userId.equals(message.getReceiverId())) return ResponseEntity.status(403).body("Bạn không thuộc cuộc trò chuyện này.");
        if (emoji == null || emoji.isBlank() || emoji.length() > 16) return ResponseEntity.badRequest().body("Emoji không hợp lệ.");
        return publishPrivateUpdate(msgRepo.toggleReaction(messageId, emoji, userId), "UPDATE");
    }

    private ResponseEntity<?> publishPrivateUpdate(PrivateMessage message, String action) {
        Map<String, Object> event = Map.of("action", action, "message", message);
        messagingTemplate.convertAndSend("/topic/private/" + message.getSenderId(), (Object) event);
        messagingTemplate.convertAndSend("/topic/private/" + message.getReceiverId(), (Object) event);
        return ResponseEntity.ok(message);
    }

    @PutMapping("/api/channels/messages/{messageId}")
    @ResponseBody
    public ResponseEntity<?> editChannelMessage(@PathVariable Long messageId, @RequestParam String content,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Long userId = JwtUtils.extractUserId(authorization);
        ChannelMessage message = channelMsgRepo.findById(messageId).orElse(null);
        if (userId == null) return ResponseEntity.status(401).body("Phiên đăng nhập không hợp lệ.");
        if (message == null) return ResponseEntity.notFound().build();
        var channel = chatAccess.channel(message.getChannel().getId(), userId);
        if (!message.getSender().getId().equals(userId)) return ResponseEntity.status(403).body("Bạn chỉ có thể sửa tin nhắn của mình.");
        if (!"TEXT".equals(message.getType())) return ResponseEntity.badRequest().body("Chỉ hỗ trợ sửa tin nhắn văn bản.");
        chatService.validate(new com.example.Nagomi.dto.request.ChatSendRequest(content,"TEXT",null,null));
        return publishMessageUpdate(channelMsgRepo.patch(messageId, Map.of("content",content.trim(),"edited",true,
                "mentions",chatService.mentions(content,channel,userId))), "UPDATE");
    }

    @DeleteMapping("/api/channels/messages/{messageId}")
    @ResponseBody
    public ResponseEntity<?> deleteChannelMessage(@PathVariable Long messageId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Long userId = JwtUtils.extractUserId(authorization);
        ChannelMessage message = channelMsgRepo.findById(messageId).orElse(null);
        if (userId == null) return ResponseEntity.status(401).body("Phiên đăng nhập không hợp lệ.");
        if (message == null) return ResponseEntity.notFound().build();
        var channel = chatAccess.channel(message.getChannel().getId(), userId);
        if (!message.getSender().getId().equals(userId)) return ResponseEntity.status(403).body("Bạn chỉ có thể xóa tin nhắn của mình.");
        Long channelId = message.getChannel().getId();
        channelMsgRepo.delete(message);
        inbox.changed(message);
        messagingTemplate.convertAndSend("/topic/channel/" + channelId, (Object) Map.of("action", "DELETE", "id", messageId));
        return ResponseEntity.ok().build();
    }

    @PutMapping("/api/channels/messages/{messageId}/pin")
    @ResponseBody
    public ResponseEntity<?> togglePin(@PathVariable Long messageId,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Long userId = JwtUtils.extractUserId(authorization);
        ChannelMessage message = channelMsgRepo.findById(messageId).orElse(null);
        if (userId == null) return ResponseEntity.status(401).body("Phiên đăng nhập không hợp lệ.");
        if (message == null) return ResponseEntity.notFound().build();
        var channel = chatAccess.channel(message.getChannel().getId(), userId);
        if (!chatAccess.canPin(channel,userId,message.getSender().getId())) return ResponseEntity.status(403).body("Bạn chỉ có thể ghim tin nhắn của mình.");
        return publishMessageUpdate(channelMsgRepo.togglePin(messageId), "UPDATE");
    }

    @PutMapping("/api/channels/messages/{messageId}/reaction")
    @ResponseBody
    public ResponseEntity<?> toggleReaction(@PathVariable Long messageId, @RequestParam String emoji,
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        Long userId = JwtUtils.extractUserId(authorization);
        ChannelMessage message = channelMsgRepo.findById(messageId).orElse(null);
        if (userId == null) return ResponseEntity.status(401).body("Phiên đăng nhập không hợp lệ.");
        if (message == null) return ResponseEntity.notFound().build();
        var channel = chatAccess.channel(message.getChannel().getId(), userId);
        if (emoji == null || emoji.isBlank() || emoji.length() > 16) return ResponseEntity.badRequest().body("Emoji không hợp lệ.");
        return publishMessageUpdate(channelMsgRepo.toggleReaction(messageId, emoji, userId), "UPDATE");
    }

    private ResponseEntity<?> publishMessageUpdate(ChannelMessage message, String action) {
        messagingTemplate.convertAndSend("/topic/channel/" + message.getChannel().getId(), (Object) Map.of("action", action, "message", message));
        return ResponseEntity.ok(message);
    }

}
