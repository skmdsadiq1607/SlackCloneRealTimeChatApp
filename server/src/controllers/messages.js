import Message from "../models/Message.js";
import Channel from "../models/Channel.js";
import User from "../models/User.js";
import { ApiError } from "../utils/errors.js";
import { getIO } from "../sockets/index.js";
import { processWorkspaceMessage } from "../services/workspaceAI.js";

const DELETE_FOR_EVERYONE_WINDOW_MS = 10 * 60 * 1000;

async function withSenderProfiles(messages) {
  const list = Array.isArray(messages) ? messages : [messages];
  const users = await User.find({
    username: { $in: [...new Set(list.map(message => message.senderId).filter(Boolean))] }
  }).select("username avatarUrl");
  const profiles = new Map(users.map(user => [user.username, user]));

  const enriched = list.map(message => {
    const plain = typeof message.toObject === "function" ? message.toObject() : message;
    return {
      ...plain,
      senderAvatarUrl: profiles.get(plain.senderId)?.avatarUrl || ""
    };
  });

  return Array.isArray(messages) ? enriched : enriched[0];
}

const populateReply = message =>
  message.populate({
    path: 'replyTo',
    select: 'content senderId fileUrl fileType createdAt'
  });

const cleanReactions = (reactions = []) =>
  reactions
    .filter(reaction => reaction?.emoji && reaction?.username)
    .map(reaction => ({
      emoji: reaction.emoji,
      username: reaction.username
    }));

async function assertMessageOwner(messageId, username) {
  const message = await Message.findById(messageId);
  if (!message) throw new ApiError(404, "Message not found");

  const channel = await Channel.findById(message.channelId);
  if (!channel || !channel.members.includes(username)) {
    throw new ApiError(403, "Private channel");
  }

  if (message.senderId !== username) {
    throw new ApiError(403, "You can only change your own messages");
  }

  return { message, channel };
}

// 🔹 Get messages for a channel
export const getMessages = async (req, res) => {
  try {
    const { channelId } = req.params;
    const channel = await Channel.findById(channelId);
    if (!channel) return res.status(404).json({ message: "Channel not found" });
    if (!channel.members.includes(req.user.username)) return res.status(403).json({ message: "Private channel" });

    const messages = await Message.find({
      channelId,
      hiddenFor: { $ne: req.user.username },
      $or: [
        { expiresAt: null },
        { expiresAt: { $gt: new Date() } }
      ]
    })
      .populate({
        path: 'replyTo',
        select: 'content senderId fileUrl fileType createdAt'
      })
      .sort({ createdAt: 1 });

    res.json({ success: true, messages: await withSenderProfiles(messages) });

  } catch (err) {
    console.log("GET MESSAGES ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

// 🔹 Send message
export const sendMessage = async (req, res) => {
  try {
    const { channelId } = req.params;
    const { content, replyTo, fileUrl, fileType, clientTempId } = req.body;

    if (!content && !fileUrl) {
  return res.status(400).json({ message: "Content or file required" });
}

    const channel = await Channel.findById(channelId);
    if (!channel) throw new ApiError(404, "Channel not found");
    if (!channel.members.includes(req.user.username)) throw new ApiError(403, "Private channel");
    const expiresAt = channel?.disappearingMessagesEnabled
      ? new Date(Date.now() + channel.disappearingMessageSeconds * 1000)
      : null;

    const message = await Message.create({
      channelId,
      content,
      senderId: req.user.username,
      replyTo: replyTo || null,
      fileUrl: fileUrl || null,
      fileType: fileType || null,
      expiresAt
    });

    // 🔥 EMIT HERE (inside try)
    const io = getIO();
    if (message.replyTo) await populateReply(message);
    const plainMessage = typeof message.toObject === "function" ? message.toObject() : message;
    const messageWithProfile = {
      ...plainMessage,
      clientTempId: clientTempId || undefined,
      senderAvatarUrl: req.user.avatarUrl || ""
    };
    io.to(channelId).emit("newMessage", messageWithProfile);
    processWorkspaceMessage({ channelId, message }).catch(err => {
      console.error("[workspace-ai] message processing failed", err);
    });

    res.status(201).json({ success: true, message: messageWithProfile });

  } catch (err) {
    console.log("SEND MESSAGE ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

// 🔹 React to message
export const addReaction = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { emoji } = req.body;

    const message = await Message.findById(messageId);

    if (!message) {
      return res.status(404).json({ message: "Message not found" });
    }

    const channel = await Channel.findById(message.channelId);
    if (!channel || !channel.members.includes(req.user.username)) {
      return res.status(403).json({ message: "Private channel" });
    }

    if (!message.reactions) {
      message.reactions = [];
    }

    const username = req.user.username;
    message.reactions = cleanReactions(message.reactions);
    const existingReaction = message.reactions.find(reaction => reaction.username === username);

    if (existingReaction?.emoji === emoji) {
      message.reactions = message.reactions.filter(reaction => reaction.username !== username);
    } else if (existingReaction) {
      existingReaction.emoji = emoji;
    } else {
      message.reactions.push({ emoji, username });
    }

    await message.save();

    // 🔥 EMIT HERE (inside try)
    const io = getIO();
    const messageWithProfile = await withSenderProfiles(message);
    io.to(message.channelId.toString()).emit("reactionUpdate", messageWithProfile);

    res.json({ success: true, message: messageWithProfile });

  } catch (err) {
    console.log("REACTION ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

export const editMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const { content } = req.body;

    if (!content?.trim()) {
      return res.status(400).json({ message: "Message content required" });
    }

    const { message } = await assertMessageOwner(messageId, req.user.username);
    message.content = content.trim();
    message.editedAt = new Date();
    await message.save();

    const io = getIO();
    const messageWithProfile = await withSenderProfiles(message);
    io.to(message.channelId.toString()).emit("messageUpdated", messageWithProfile);

    res.json({ success: true, message: messageWithProfile });
  } catch (err) {
    console.log("EDIT MESSAGE ERROR:", err);
    res.status(err.statusCode || 500).json({ message: err.message || "Server error" });
  }
};

export const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;
    const scope = req.body?.scope === "everyone" ? "everyone" : "me";
    const message = await Message.findById(messageId);
    if (!message) throw new ApiError(404, "Message not found");

    const channel = await Channel.findById(message.channelId);
    if (!channel || !channel.members.includes(req.user.username)) {
      throw new ApiError(403, "Private channel");
    }

    const channelId = message.channelId.toString();

    if (scope === "me") {
      if (!message.hiddenFor.includes(req.user.username)) {
        message.hiddenFor.push(req.user.username);
        await message.save();
      }

      return res.json({ success: true, messageId, scope: "me" });
    }

    if (message.senderId !== req.user.username) {
      throw new ApiError(403, "You can only delete your own messages for everyone");
    }

    const messageAge = Date.now() - new Date(message.createdAt).getTime();
    if (messageAge > DELETE_FOR_EVERYONE_WINDOW_MS) {
      throw new ApiError(403, "Delete for everyone is no longer available");
    }

    await message.deleteOne();

    const io = getIO();
    io.to(channelId).emit("messageDeleted", { messageId });

    res.json({ success: true, messageId, scope: "everyone" });
  } catch (err) {
    console.log("DELETE MESSAGE ERROR:", err);
    res.status(err.statusCode || 500).json({ message: err.message || "Server error" });
  }
};
