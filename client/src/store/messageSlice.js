import { create } from 'zustand';
import { api } from '../api';

const isExpired = (message) =>
  message.expiresAt && new Date(message.expiresAt).getTime() <= Date.now();

const upsertMessage = (messages, nextMessage) => {
  if (!nextMessage || isExpired(nextMessage)) return messages;

  const exists = messages.some(message =>
    message._id === nextMessage._id ||
    (message.clientTempId && message.clientTempId === nextMessage.clientTempId)
  );
  if (exists) {
    return messages.map(message =>
      message._id === nextMessage._id ||
      (message.clientTempId && message.clientTempId === nextMessage.clientTempId)
        ? { ...message, ...nextMessage, pending: false }
        : message
    );
  }

  return [...messages, nextMessage];
};

export const useMessageStore = create((set, get) => ({
  messages: [],

  async fetchMessages(channelId) {
    if (!channelId) return set({ messages: [] });

    const { data } = await api.get(`/messages/${channelId}`);
    set({ messages: (data.messages || []).filter(message => !isExpired(message)) });
  },
async sendMessage(channelId, content, replyTo, fileUrl, fileType, options = {}) {
  const user = JSON.parse(localStorage.getItem("user") || "null");
  const canOptimisticRender = !fileUrl && !fileType;
  const clientTempId = canOptimisticRender ? `temp-${Date.now()}-${Math.random().toString(36).slice(2)}` : undefined;

  if (canOptimisticRender) {
    const optimisticMessage = {
      _id: clientTempId,
      clientTempId,
      channelId,
      content,
      senderId: user?.username,
      senderAvatarUrl: user?.avatarUrl || '',
      replyTo: options.replyToMessage || replyTo || null,
      reactions: [],
      createdAt: new Date().toISOString(),
      pending: true
    };

    set(state => ({
      messages: upsertMessage(state.messages, optimisticMessage)
    }));
  }

  try {
    const { data } = await api.post(`/messages/${channelId}`, {
      content,
      replyTo,
      fileUrl,
      fileType,
      clientTempId,
      username: user?.username
    });
    
    set(state => ({
      messages: upsertMessage(state.messages, data.message)
    }));


    return data; 
  } catch (err) {
    if (clientTempId) get().removeMessage(clientTempId);
    console.log("SEND ERROR:", err.response?.data || err.message);
    throw err.response?.data?.message || "Send failed";
  }
},

  async editMessage(channelId, messageId, content) {
    try {
      const { data } = await api.put(`/messages/${channelId}/${messageId}`, {
        content
      });

      get().updateMessage(data.message);
      return data.message;
    } catch (err) {
      console.log("EDIT ERROR:", err.response?.data || err.message);
      throw err.response?.data?.message || "Edit failed";
    }
  },

  async deleteMessage(channelId, messageId, scope = 'me') {
    try {
      await api.delete(`/messages/${channelId}/${messageId}`, {
        data: { scope }
      });
      get().removeMessage(messageId);
    } catch (err) {
      console.log("DELETE ERROR:", err.response?.data || err.message);
      throw err.response?.data?.message || "Delete failed";
    }
  },

  addMessage(message) {
    set({
      messages: upsertMessage(get().messages, message)
    });
  },

  updateMessage(updated) {
    set({
      messages: get().messages.map(m =>
        m._id === updated._id ? { ...m, ...updated } : m
      )
    });
  },

  removeMessage(messageId) {
    set({
      messages: get().messages.filter(m => m._id !== messageId)
    });
  },

  updateSenderAvatar(username, avatarUrl) {
    if (!username) return;

    set({
      messages: get().messages.map(message =>
        message.senderId === username
          ? { ...message, senderAvatarUrl: avatarUrl || '' }
          : message
      )
    });
  },

  removeExpiredMessages() {
    set({
      messages: get().messages.filter(message => !isExpired(message))
    });
  }
}));
