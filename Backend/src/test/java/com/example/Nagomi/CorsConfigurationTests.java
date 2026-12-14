package com.example.Nagomi;

import com.example.Nagomi.config.CorsConfig;
import com.example.Nagomi.config.WebConfig;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockServletContext;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.setup.MockMvcBuilders.webAppContextSetup;

class CorsConfigurationTests {
    @Configuration
    @EnableWebMvc
    @Import({CorsConfig.class, WebConfig.class, Probe.class})
    static class Config {}

    @RestController
    static class Probe {
        @GetMapping("/api/cors-probe")
        String probe() { return "ok"; }
    }

    @Test
    void localhostAndLanOriginsCanReadApiAndPreflightWithAuthorization() throws Exception {
        try (var context = new AnnotationConfigWebApplicationContext()) {
            context.setServletContext(new MockServletContext());
            context.register(Config.class);
            context.refresh();
            var mvc = webAppContextSetup(context).build();
            for (String origin : new String[]{"http://localhost:8081", "http://192.168.1.5:8081"}) {
                mvc.perform(get("/api/cors-probe").header("Origin", origin))
                        .andExpect(status().isOk())
                        .andExpect(header().string("Access-Control-Allow-Origin", origin));
                mvc.perform(options("/api/cors-probe").header("Origin", origin)
                                .header("Access-Control-Request-Method", "GET")
                                .header("Access-Control-Request-Headers", "authorization,content-type"))
                        .andExpect(status().isOk())
                        .andExpect(header().string("Access-Control-Allow-Origin", origin))
                        .andExpect(header().string("Access-Control-Allow-Credentials", "true"));
            }
        }
    }
}
