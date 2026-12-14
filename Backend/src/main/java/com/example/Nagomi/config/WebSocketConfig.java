package com.example.Nagomi.config;

import com.example.Nagomi.service.MusicAccessService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessagingException;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;

import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {
    private final MusicAccessService musicAccess;
    private final ObjectMapper json = new ObjectMapper();
    @org.springframework.beans.factory.annotation.Autowired
    private com.example.Nagomi.service.ChatAccessService chatAccess;

    public WebSocketConfig(MusicAccessService musicAccess) {
        this.musicAccess = musicAccess;
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(new ChannelInterceptor() {
            @Override
            public Message<?> preSend(Message<?> message,
                    MessageChannel channel) {
                var headers = MessageHeaderAccessor.getAccessor(message,
                        StompHeaderAccessor.class);
                if (headers != null && StompCommand.SEND.equals(headers.getCommand())) {
                    String destination = headers.getDestination();
                    if (destination != null && destination.startsWith("/app/voice.join/")) {
                        Long channelId = Long.valueOf(destination.substring("/app/voice.join/".length()));
                        var member = musicAccess.requireMember(channelId, headers.getFirstNativeHeader("Authorization"));
                        try {
                            byte[] payload = (byte[]) message.getPayload();
                            var user = json.readTree(payload);
                            if (!user.has("id") || user.get("id").asLong() != member.getUser().getId())
                                throw new MessagingException("Voice identity does not match token");
                        } catch (java.io.IOException ex) {
                            throw new MessagingException("Invalid voice identity", ex);
                        }
                        var session = headers.getSessionAttributes();
                        if (session == null) throw new MessagingException("Voice session required");
                        if (session.containsKey("voiceChannelId") && !channelId.equals(session.get("voiceChannelId")))
                            throw new MessagingException("Leave the current voice session first");
                        if (session.containsKey("voiceUserId") && !member.getUser().getId().equals(session.get("voiceUserId")))
                            throw new MessagingException("Voice identity cannot change within a session");
                        session.put("voiceUserId", member.getUser().getId());
                        session.put("voiceChannelId", channelId);
                    } else if (destination != null && destination.startsWith("/app/voice.leave/")) {
                        String[] parts = destination.substring("/app/voice.leave/".length()).split("/");
                        var session = headers.getSessionAttributes();
                        if (parts.length != 2 || session == null
                                || !Long.valueOf(parts[0]).equals(session.get("voiceChannelId"))
                                || !Long.valueOf(parts[1]).equals(session.get("voiceUserId")))
                            throw new MessagingException("Cannot remove another voice member");
                    }
                }
                if (headers != null && StompCommand.SUBSCRIBE.equals(headers.getCommand())) {
                    String destination = headers.getDestination();
                    if (destination != null && (destination.startsWith("/topic/private/") || destination.startsWith("/topic/channel/") || destination.startsWith("/topic/chat.inbox."))) {
                        String authorization=headers.getFirstNativeHeader("Authorization");
                        Long user=chatAccess.identity(authorization);
                        if(destination.matches("/topic/channel/[0-9]+")) chatAccess.channel(Long.valueOf(destination.substring(destination.lastIndexOf('/')+1)),user);
                        else if(destination.matches("/topic/private/[0-9]+")) {
                            if(!user.equals(Long.valueOf(destination.substring(destination.lastIndexOf('/')+1)))) throw new MessagingException("Private subscription denied");
                        } else if(destination.matches("/topic/chat\\.inbox\\.[0-9]+")) {
                            if(!user.equals(Long.valueOf(destination.substring(destination.lastIndexOf('.')+1)))) throw new MessagingException("Inbox subscription denied");
                        } else throw new MessagingException("Chat subscription denied");
                    }
                    if (destination != null && destination.startsWith("/topic/music")) {
                        if (!destination.matches("/topic/music(?:\\.sync)?\\.[0-9]+"))
                            throw new MessagingException("Music subscription not allowed");
                        Long channelId = Long.valueOf(destination.substring(destination.lastIndexOf('.') + 1));
                        musicAccess.requireMember(channelId, headers.getFirstNativeHeader("Authorization"));
                    }
                }
                if (headers != null && StompCommand.SEND.equals(headers.getCommand())
                        && headers.getDestination() != null && (headers.getDestination().startsWith("/topic/music")
                        || headers.getDestination().startsWith("/topic/private/") || headers.getDestination().startsWith("/topic/channel/")
                        || headers.getDestination().startsWith("/topic/chat.inbox.")))
                    throw new MessagingException("Chat and music events are controlled by the server");
                return message;
            }
        });
    }
    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws").setAllowedOriginPatterns("*").withSockJS();
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        // Thêm "/topic" vào đây
        registry.enableSimpleBroker("/queue", "/topic");
        registry.setApplicationDestinationPrefixes("/app");
    }
}
