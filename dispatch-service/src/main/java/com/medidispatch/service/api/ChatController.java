package com.medidispatch.service.api;

import com.medidispatch.service.CaseChat;
import com.medidispatch.service.auth.Caller;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The case chat over HTTP. Open to the patient, their people, the crew whose unit is on the case and the control
 * room ({@code Access.chat}, which logs every look); anyone else gets 403. Phones poll the thread every 2 seconds
 * with the last {@code seq} they have.
 */
@RestController
@RequestMapping("/api/cases/{id}/chat")
public class ChatController {

    /**
     * {@code {"text": "Door is open"}}
     *
     * @param text the message
     */
    public record ChatRequest(String text) {}

    private final CaseChat chat;

    /**
     * @param chat the threads
     */
    public ChatController(CaseChat chat) {
        this.chat = chat;
    }

    /**
     * {@code GET /api/cases/{id}/chat?after=12}: whether the thread is open, and the messages after seq 12 (all of
     * them without {@code after}). 404 for an unknown case.
     *
     * @param id    the case
     * @param after the last seq the caller already has
     * @return the thread
     */
    @PreAuthorize("@access.chat(#id)")
    @GetMapping
    public CaseChat.ChatThread read(@PathVariable String id, @RequestParam(defaultValue = "0") long after) {
        return chat.read(Caller.current(), id, after);
    }

    /**
     * {@code POST /api/cases/{id}/chat {"text": "..."}}: 201 with the stored message. 400 empty or over 500
     * characters, 404 unknown case, 409 closed case, 429 more than 20 a minute.
     *
     * @param id      the case
     * @param request the message
     * @return the message as stored
     */
    @PreAuthorize("@access.chat(#id)")
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CaseChat.Message send(@PathVariable String id, @RequestBody ChatRequest request) {
        return chat.send(Caller.current(), id, request.text());
    }
}
