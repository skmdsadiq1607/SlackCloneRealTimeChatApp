import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { corsOptions } from './config/cors.js';
import authRoutes from './routes/auth.js';
import channelRoutes from './routes/channels.js';
import messageRoutes from './routes/messages.js';
import dmRoutes from './routes/dm.js';
import fileRoutes from './routes/files.js';
import aiWorkspaceRoutes from './routes/aiWorkspace.js';
import { errorMiddleware } from './utils/errors.js';

const app = express();
app.set('trust proxy', 1);
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get('/health', (req, res) => res.json({ success: true, message: 'API healthy' }));
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/channels', channelRoutes);
app.use('/api/v1/messages', messageRoutes);
app.use('/api/v1/dm', dmRoutes);
app.use('/api/v1/files', fileRoutes);
app.use('/api/v1/ai-workspace', aiWorkspaceRoutes);
app.use(errorMiddleware);


export default app;
