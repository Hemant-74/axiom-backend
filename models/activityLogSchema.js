const mongoose = require("mongoose");

const activityLogSchema = new mongoose.Schema({
  boardId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Board",
    required: true,
    index: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  actionType: {
    type: String,
    enum: ['WORKSPACE CREATED', 'WORKSPACE UPDATED', 'WORKSPACE DELETED', 'USER JOINED', 'STAGE CREATED', 'STAGE DELETED', 'TASK CREATED', 'TASK UPDATED', 'TASK DELETED', 'TASK MOVED'],
    required: true
  },
  entityTitle: {
    type: String,
    required: true
  },
  details: {
    type: String,
  }
}, { timestamps: true });

module.exports = mongoose.model('ActivityLog', activityLogSchema);