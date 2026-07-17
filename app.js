//dns setting
const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);

// core modules
const http = require('http');

// external modules
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const { Server } = require('socket.io');
const helmet = require('helmet');

// local modules
const authRouter = require('./routes/authRouter');
const boardRouter = require('./routes/boardRouter');
const activityRouter = require('./routes/activityRouter');


dotenv.config();

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());


//middlewares
app.use('/api/auth', authRouter);
app.use('/api/board', boardRouter);
app.use('/api/activity', activityRouter);

// wrapping express app
const server = http.createServer(app);

// initiallizing socket.io
const io = new Server(server, {
    cors : {
        origin : process.env.FRONTEND_URL,
        methods : ["GET" , "POST" , "PUT" , "DELETE"],
    }
});

app.set("io", io);

io.on("connection", (socket) => {
    console.log(`User connected: ${socket.id}`);

    socket.on("join_board", (boardId) => {
        socket.join(boardId);
        console.log(`User ${socket.id} joined board: ${boardId}`);
    });

    socket.on("leave_board", (boardId) => {
        socket.leave(boardId);
        console.log(`User ${socket.id} left board: ${boardId}`);
    });

    socket.on("disconnect", () => {
        console.log(`User disconnected: ${socket.id}`);
    });
});

mongoose.connect(process.env.MONGO_URI)
.then(() => {
    console.log("Connected to MongoDB");
}).catch((error) => {
    console.error("Error connecting to MongoDB:", error);
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
    console.log(`Server and Websockets is running on port ${PORT}`);
});
