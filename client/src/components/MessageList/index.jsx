import React, { useState, useEffect, useRef } from 'react';
import { api } from '../../api';
import { useMessageStore } from '../../store/messageSlice';
import { useAuthStore } from '../../store/authSlice';
import Picker from '@emoji-mart/react';
import data from '@emoji-mart/data';
import Avatar from '../Avatar';

const DELETE_FOR_EVERYONE_WINDOW_MS = 10 * 60 * 1000;

export default function MessageList({ messages, channelId, setReply }) {

  const fetchMessages = useMessageStore(s => s.fetchMessages);
  const editMessage = useMessageStore(s => s.editMessage);
  const deleteMessage = useMessageStore(s => s.deleteMessage);
  const user = useAuthStore(s => s.user);
  const [openPicker, setOpenPicker] = useState(null);
  const [openMenu, setOpenMenu] = useState(null);
  const [openDeleteMenu, setOpenDeleteMenu] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editContent, setEditContent] = useState("");
  const bottomRef = useRef();
  const [isAwayFromBottom, setIsAwayFromBottom] = useState(false);
  const [newMessageCount, setNewMessageCount] = useState(0);
  const previousMessageCountRef = useRef(messages.length);
  const previousChannelRef = useRef(channelId);

  const updateScrollState = () => {
    const scrollContainer = bottomRef.current?.closest(".messages-area");
    if (!scrollContainer) return;

    const distanceFromBottom =
      scrollContainer.scrollHeight - scrollContainer.scrollTop - scrollContainer.clientHeight;
    setIsAwayFromBottom(distanceFromBottom > 140);
  };

  useEffect(() => {
    const scrollContainer = bottomRef.current?.closest(".messages-area");
    if (!scrollContainer) return;

    scrollContainer.addEventListener("scroll", updateScrollState, { passive: true });
    updateScrollState();

    return () => {
      scrollContainer.removeEventListener("scroll", updateScrollState);
    };
  }, []);

  useEffect(() => {
    if (previousChannelRef.current !== channelId) {
      previousChannelRef.current = channelId;
      previousMessageCountRef.current = messages.length;
      setNewMessageCount(0);
      requestAnimationFrame(updateScrollState);
    }
  }, [channelId, messages.length]);

  useEffect(() => {
    const previousCount = previousMessageCountRef.current;
    const addedCount = messages.length - previousCount;

    if (addedCount > 0 && previousChannelRef.current === channelId) {
      setNewMessageCount(current => current + addedCount);
    }

    previousMessageCountRef.current = messages.length;
    requestAnimationFrame(updateScrollState);
  }, [messages.length, channelId]);

  const scrollToLatest = () => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    setNewMessageCount(0);
    requestAnimationFrame(updateScrollState);
  };

  async function react(messageId, emoji) {
    await api.post(`/messages/${channelId}/${messageId}/reactions`, { emoji });
    await fetchMessages(channelId);
    setOpenPicker(null);
    setOpenMenu(null);
  }

  async function saveEdit(messageId) {
    if (!editContent.trim()) return;
    await editMessage(channelId, messageId, editContent);
    setEditingId(null);
    setEditContent("");
  }

  async function remove(messageId, scope) {
    const label = scope === "everyone" ? "Delete this message for everyone?" : "Delete this message just for you?";
    if (!window.confirm(label)) return;
    await deleteMessage(channelId, messageId, scope);
    setOpenMenu(null);
    setOpenDeleteMenu(null);
  }

  const formatMessageDate = (value) =>
    value
      ? new Date(value).toLocaleDateString('en-US', {
          month: '2-digit',
          day: '2-digit',
          year: 'numeric'
        })
      : '';

  const getSenderAvatar = (message) => {
    if (message.senderAvatarUrl) return message.senderAvatarUrl;
    if (message.senderId === user?.username) return user?.avatarUrl || '';
    return '';
  };

  const getReplyPreview = (message) => {
    const reply = message.replyTo;
    if (!reply) return null;
    if (typeof reply === 'string') {
      const original = messages.find(item => item._id === reply);
      return {
        sender: original?.senderId || 'Original message',
        text: original?.content || (original?.fileUrl ? 'Attachment' : 'Message unavailable')
      };
    }

    return {
      sender: reply.senderId || 'Original message',
      text: reply.content || (reply.fileUrl ? 'Attachment' : 'Message unavailable')
    };
  };

  const getReactionGroups = (message) => {
    const groups = new Map();

    (message.reactions || []).forEach(reaction => {
      if (!reaction?.emoji) return;
      const current = groups.get(reaction.emoji) || {
        emoji: reaction.emoji,
        count: 0,
        mine: false
      };

      current.count += reaction.count || 1;
      current.mine = current.mine || reaction.username === user?.username;
      groups.set(reaction.emoji, current);
    });

    return [...groups.values()];
  };

  const canDeleteForEveryone = (message) => {
    if (message.senderId !== user?.username || !message.createdAt) return false;
    return Date.now() - new Date(message.createdAt).getTime() <= DELETE_FOR_EVERYONE_WINDOW_MS;
  };

  return (
    <div className="messages">

      {messages.map(m => {
        const isMine = m.senderId === user?.username;
        const replyPreview = getReplyPreview(m);
        const reactionGroups = getReactionGroups(m);
        const isMenuOpen = openMenu === m._id;
        const isDeleteOpen = openDeleteMenu === m._id;
        const showDeleteForEveryone = canDeleteForEveryone(m);

        return (
        <div className={isMine ? "message mine" : "message"} key={m._id}>

          <div className="message-card">

            {/* 🔥 Username */}
            <div className="message-user-row">
              <Avatar src={getSenderAvatar(m)} name={m.senderId || 'User'} />
              <div className="message-meta">
                <span className="message-user">
                  {m.senderId || 'User'}
                </span>
                <span className="message-date">
                  {formatMessageDate(m.createdAt)}
                </span>
              </div>
            </div>

            {/* 🔥 Reply UI (clean + attached) */}
            {replyPreview && (
              <div className="reply-box">
                <span className="reply-label">Replying to {replyPreview.sender}</span>
                <p className="reply-text">{replyPreview.text}</p>
              </div>
            )}

            {editingId === m._id ? (
              <div className="edit-message-box">
                <textarea
                  value={editContent}
                  onChange={(event) => setEditContent(event.target.value)}
                  autoFocus
                />
                <div className="edit-message-actions">
                  <button onClick={() => saveEdit(m._id)}>Save</button>
                  <button onClick={() => {
                    setEditingId(null);
                    setEditContent("");
                  }}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : m.content && (
              <p className="message-text">
                {m.content}
                {m.editedAt && <span className="edited-label"> edited</span>}
              </p>
            )}

            {/* 🔥 File preview */}
           {m.fileUrl && (
  <div className="file-card">

    {m.fileType?.startsWith("audio") ? (
      <div className="voice-message">
        <span>Voice message</span>
        <audio src={m.fileUrl} controls />
      </div>
    ) : m.fileType?.startsWith("image") ? (
      <img src={m.fileUrl} alt="file" className="file-image" />
    ) : (
      <div className="file-info">

        <div className="file-meta">
          <span className="file-icon">📄</span>

          <div>
            <div className="file-name">
              {m.fileUrl.split("/").pop()}
            </div>
          </div>
        </div>

        <a
          href={m.fileUrl}
          target="_blank"
          rel="noreferrer"
          className="download-btn"
        >
          ⬇ Download
        </a>

      </div>
    )}

  </div>
)}

            {/* 🔥 Reactions */}
            <div className="reactions">
              {reactionGroups.map(r => (
                <button
                  type="button"
                  className={r.mine ? "reaction mine" : "reaction"}
                  key={r.emoji}
                  onClick={r.mine ? () => react(m._id, r.emoji) : undefined}
                  title={r.mine ? "Remove your reaction" : undefined}
                  aria-label={r.mine ? `Remove ${r.emoji} reaction` : `${r.count} ${r.emoji} reactions`}
                >
                  {r.emoji} {r.count}
                </button>
              ))}
            </div>

            {/* 🔥 Actions */}
            <div className="message-menu-wrap">
              <button
                type="button"
                className="message-menu-trigger"
                onClick={() => {
                  const nextOpen = isMenuOpen ? null : m._id;
                  setOpenMenu(nextOpen);
                  setOpenDeleteMenu(null);
                  setOpenPicker(null);
                }}
                aria-label="Message actions"
                aria-expanded={isMenuOpen}
              >
                ...
              </button>

              {isMenuOpen && (
                <div className="message-menu">
                  <button type="button" onClick={() => {
                    setReply(m);
                    setOpenMenu(null);
                  }}>
                    Reply
                  </button>

                  {isMine && m.content && (
                    <button type="button" onClick={() => {
                      setEditingId(m._id);
                      setEditContent(m.content);
                      setOpenPicker(null);
                      setOpenMenu(null);
                    }}>
                      Edit
                    </button>
                  )}

                  <button type="button" onClick={() => {
                    setOpenPicker(openPicker === m._id ? null : m._id);
                    setOpenDeleteMenu(null);
                  }}>
                    Emoji
                  </button>

                  <button type="button" onClick={() => {
                    setOpenDeleteMenu(isDeleteOpen ? null : m._id);
                    setOpenPicker(null);
                  }}>
                    Delete
                  </button>

                  {isDeleteOpen && (
                    <div className="delete-options">
                      <button type="button" onClick={() => remove(m._id, "me")}>
                        Delete for me
                      </button>
                      {showDeleteForEveryone && (
                        <button type="button" onClick={() => remove(m._id, "everyone")}>
                          Delete for everyone
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="actions legacy-actions">
              <button onClick={() => setReply(m)}>Reply</button>

              {isMine && m.content && (
                <button onClick={() => {
                  setEditingId(m._id);
                  setEditContent(m.content);
                  setOpenPicker(null);
                }}>
                  Edit
                </button>
              )}

              {isMine && (
                <button className="delete-message-btn" onClick={() => remove(m._id)}>
                  Delete
                </button>
              )}

              <button onClick={() =>
                setOpenPicker(openPicker === m._id ? null : m._id)
              }>
                😊
              </button>
            </div>

            {/* 🔥 Emoji Picker */}
            {openPicker === m._id && (
              <div className="emoji-picker">
                <Picker
                  data={data}
                  onEmojiSelect={(emoji) => react(m._id, emoji.native)}
                />
              </div>
            )}

          </div>

        </div>
        );
      })}

      <div ref={bottomRef}></div>
      {(isAwayFromBottom || newMessageCount > 0) && (
        <button type="button" className="scroll-latest-btn" onClick={scrollToLatest}>
          {newMessageCount > 0 ? `${newMessageCount} new messages` : "Scroll to latest"}
        </button>
      )}

    </div>
  );
}
