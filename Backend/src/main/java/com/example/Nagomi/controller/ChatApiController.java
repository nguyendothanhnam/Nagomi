package com.example.Nagomi.controller;

import com.example.Nagomi.dto.request.ChatSendRequest;
import com.example.Nagomi.service.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.format.annotation.DateTimeFormat;
import java.time.LocalDate;
import java.util.Map;

@RestController
@RequestMapping("/api/chat")
public class ChatApiController {
    private final ChatMessageService chat;
    private final ChatAccessService access;
    private final ChatInboxService inbox;
    public ChatApiController(ChatMessageService chat,ChatAccessService access,ChatInboxService inbox) {
        this.chat=chat;this.access=access;this.inbox=inbox;
    }
    private String validate(String type) {
        if(!"CHANNEL".equals(type)&&!"PRIVATE".equals(type)) throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST);
        return type;
    }
    @GetMapping("/{type}/{target}/messages")
    public Object messages(@PathVariable String type,@PathVariable Long target,
            @RequestHeader(value="Authorization",required=false) String authorization,
            @RequestParam(required=false) Long before,@RequestParam(defaultValue="30") int limit,
            @RequestParam(required=false) String q,@RequestParam(required=false) Long senderId,
            @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required=false) @DateTimeFormat(iso=DateTimeFormat.ISO.DATE) LocalDate to,@RequestParam(defaultValue="false") boolean pinned) {
        validate(type);Long user=access.identity(authorization);var filters=new ChatMessageService.Filters(q,senderId,from,to,pinned);
        return "CHANNEL".equals(type)?chat.channelPage(user,target,before,limit,filters):chat.privatePage(user,target,before,limit,filters);
    }
    @PostMapping("/{type}/{target}/messages")
    public Object send(@PathVariable String type,@PathVariable Long target,@RequestBody ChatSendRequest request,
                       @RequestHeader(value="Authorization",required=false) String authorization) {
        validate(type);Long user=access.identity(authorization);
        return "CHANNEL".equals(type)?chat.sendChannel(user,target,request):chat.sendPrivate(user,target,request);
    }
    @GetMapping("/{type}/{target}/messages/{messageId}/context")
    public Object context(@PathVariable String type,@PathVariable Long target,@PathVariable Long messageId,
                          @RequestHeader(value="Authorization",required=false) String authorization) {
        return chat.context(access.identity(authorization),validate(type),target,messageId);
    }
    @GetMapping("/channels/{target}/members")
    public Object members(@PathVariable Long target,@RequestHeader(value="Authorization",required=false) String authorization) {
        var channel=access.channel(target,access.identity(authorization));
        return access.channelMembers(channel).stream().map(user->Map.of("id",user.getId(),"username",java.util.Objects.requireNonNullElse(user.getUsername(),"Thành viên"))).toList();
    }
    @GetMapping("/channels/{target}")
    public Object channel(@PathVariable Long target,@RequestHeader(value="Authorization",required=false) String authorization) {
        var channel=access.channel(target,access.identity(authorization));
        return Map.of("id",channel.getId(),"name",channel.getName(),"type",channel.getType(),"serverId",channel.getServer().getId());
    }
    @GetMapping("/inbox")
    public Object inbox(@RequestHeader(value="Authorization",required=false) String authorization) { return inbox.summary(access.identity(authorization)); }
    public record ReadRequest(long messageId) {}
    @PutMapping("/{type}/{target}/read")
    public Object read(@PathVariable String type,@PathVariable Long target,@RequestBody ReadRequest request,
                       @RequestHeader(value="Authorization",required=false) String authorization) {
        inbox.read(access.identity(authorization),validate(type),target,request.messageId());return Map.of("ok",true);
    }
}
