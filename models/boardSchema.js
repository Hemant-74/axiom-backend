const mongoose = require('mongoose');

const cardSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    default: "",
  },
  color: {
    type: String,
    default: '#FFFFFF',
  },
  priority: {
    type: String,
    enum: ['Urgent' , 'High', 'Medium', 'Low'],
    default: 'Medium'
  },
  status: {
    type: String,
    default: 'To Do'
  },
  creatorInitials: {
    type: String,
    required: true,
  },
  dueDate: {
    type: Date
  },
}, { timestamps: true });

const columnSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
  },
  cards: [cardSchema]
});

const boardSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
  },
  columns: [columnSchema],
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  members : [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  isPublic: {
    type: Boolean,
    default: true,
  },
  joinPassword: {
    type: String,
    default: null,
  }
}, { timestamps: true });

boardSchema.set('toJSON', {
  transform: function (doc, ret) {
    delete ret.joinPassword;
    return ret;
  }
});

module.exports = mongoose.model('Board', boardSchema);