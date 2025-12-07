import { config } from 'dotenv';
config();
export const env = {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.PORT) || 4000,
    clientUrl: process.env.CLIENT_URL ?? 'http://localhost:5173'
};
