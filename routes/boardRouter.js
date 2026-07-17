const express = require("express");
const router = express.Router();
const Board = require("../models/boardSchema");
const authMiddleware = require("../middleware/authMiddleware");
const User = require("../models/userSchema");
const LogActivity = require("../utils/activityLogger");
const jwt = require("jsonwebtoken");

const hasAccess = (userId) => ({
  $or: [{ owner: userId }, { members: userId }],
});

// handling for the board fetching
router.get("/public/:boardId", async (req, res) => {
  try {
    const board = await Board.findOne({ _id: req.params.boardId });

    if (!board) {
      return res.status(404).json({ message: "Board not found." });
    }

    if (board.isPublic) {
      return res.status(200).json(board);
    }

    const authHeader = req.header("Authorization");

    const token = authHeader?.replace("Bearer ", "");
    let userId = null;

    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET || "secret123");
        userId = decoded.id || decoded._id; 
      } catch (err) {
      }
    }

    if (!userId) {
      return res
        .status(403)
        .json({ message: "This board is private. Access denied." });
    }
    
    const isOwner = board.owner.toString() === userId;
    const isMember = board.members.includes(userId);


    if (!isOwner && !isMember) {
      return res
        .status(403)
        .json({ message: "This board is private. Access denied." });
    }

    res.status(200).json(board);
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error fetching board", error: err.message });
  }
});

// handling for the fetching of all the boards belonging to a use id
router.get("/", authMiddleware, async (req, res) => {
  try {
    const boards = await Board.find(hasAccess(req.user.id))
      .select("-columns")
      .sort({ updatedAt: -1 });
    res.status(200).json(boards);
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error fetching boards", error: err.message });
  }
});

// handling for the creation of a new board
router.post("/", authMiddleware, async (req, res) => {
  try {
    const { title, columns, isPublic, joinPassword } = req.body;

    if (!title) {
      return res.status(400).json({ message: "Board title is required." });
    }

    const newBoard = new Board({
      title,
      columns: columns || [],
      owner: req.user.id,
      isPublic: isPublic !== undefined ? isPublic : true,
      joinPassword,
    });

    const savedBoard = await newBoard.save();

    await LogActivity({
      boardId: savedBoard._id,
      userId: req.user.id,
      actionType: "WORKSPACE CREATED",
      entityTitle: title,
      details: "created a new workspace",
    });

    res.status(201).json(savedBoard);
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error creating board", error: err.message });
  }
});

// handling for the joining of a board
router.post("/:boardId/join", authMiddleware, async (req, res) => {
  try {
    const { boardId } = req.params;
    const { joinPassword } = req.body;
    const board = await Board.findById(req.params.boardId);

    if (!board) {
      return res.status(404).json({ message: "Board not found." });
    }

    if (
      board.owner.toString() === req.user.id ||
      board.members.includes(req.user.id)
    ) {
      return res.status(400).json({ message: "Already a member", board });
    }

    if (board.joinPassword !== joinPassword) {
      return res.status(403).json({ message: "Invalid board password" });
    }

    board.members.push(req.user.id);
    await board.save();

    const joinedUser = await User.findById(req.user.id);

    if (joinedUser) {
      req.app.get("io").to(boardId).emit("user_joined", {
        firstName: joinedUser.firstName,
        lastName: joinedUser.lastName,
      });
    }

    await LogActivity({
      boardId,
      userId: req.user.id,
      actionType: "USER JOINED",
      entityTitle: board.title,
      details: "joined the workspace",
    });

    res.status(200).json({ message: "Board joined successfully", board });
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error joining board", error: err.message });
  }
});

// handling for the setting of a board
router.put("/:boardId/settings", authMiddleware, async (req, res) => {
  try {
    const { boardId } = req.params;
    const { title, isPublic, joinPassword } = req.body;

    const board = await Board.findById(boardId);
    if (!board) {
      return res.status(404).json({ message: "Board not found" });
    }

    // verifying ownership
    if (req.user.id.toString() !== board.owner.toString()) {
      return res.status(403).json({
        message:
          "Access Denied : Only the owner can modify the board settings.",
      });
    }

    if (title) board.title = title;

    if (typeof isPublic === "boolean") board.isPublic = isPublic;

    if (joinPassword) board.joinPassword = joinPassword;

    await board.save();

    await LogActivity({
      boardId,
      userId: req.user.id,
      actionType: "WORKSPACE UPDATED",
      entityTitle: board.title,
      details: "updated the workspace",
    });

    req.app
      .get("io")
      .to(boardId)
      .emit("refresh_board", { senderId: req.user.id });

    req.app.get("io").emit("board_updated", { boardId, senderId: req.user.id });

    res.status(200).json({
      _id: board._id,
      title: board.title,
      isPublic: board.isPublic,
    });
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error updating board.", error: err.message });
  }
});

// handling for the deletion of a Board
router.delete("/:boardId", authMiddleware, async (req, res) => {
  try {
    const { boardId } = req.params;

    // verifying ownership
    const board = await Board.findById(boardId);
    if (board.owner.toString() !== req.user.id.toString()) {
      return res
        .status(403)
        .json({ message: "Only the owner can delete this workspace." });
    }

    await Board.findByIdAndDelete(boardId);

    await LogActivity({
      boardId,
      userId: req.user.id,
      actionType: "WORKSPACE DELETED",
      entityTitle: board.title,
      details: "deleted the workspace",
    });

    req.app.get("io").to(boardId).emit("board_deleted", { boardId, senderId: req.user.id });
    res.status(200).json({ message: "Workspace deleted successfully." });
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error deleting workspace.", error: err.message });
  }
});

// handling for the creation of a new column
router.post("/:boardId/column", authMiddleware, async (req, res) => {
  try {
    const { boardId } = req.params;
    const { title } = req.body;
    if (!title)
      return res.status(400).json({ message: "Column title is required" });

    const updatedBoard = await Board.findOneAndUpdate(
      {
        _id: boardId,
        ...hasAccess(req.user.id),
      },
      {
        $push: { columns: { title, cards: [] } },
      },
      { new: true },
    );

    if (!updatedBoard)
      return res
        .status(403)
        .json({ message: "Access denied or board not found" });

    await LogActivity({
      boardId,
      userId: req.user.id,
      actionType: "STAGE CREATED",
      entityTitle: title,
      details: `added a stage in ${updatedBoard.title}`,
    });

    req.app
      .get("io")
      .to(boardId)
      .emit("refresh_board", { senderId: req.user.id });

    res.status(200).json(updatedBoard);
  } catch (err) {
    res
      .status(500)
      .json({ message: "Error creating column", error: err.message });
  }
});

// handling for the deletion of a column
router.delete(
  "/:boardId/column/:columnId",
  authMiddleware,
  async (req, res) => {
    try {
      const { boardId, columnId } = req.params;

      const board = await Board.findOne({
        _id: boardId,
        ...hasAccess(req.user.id),
      });

      if (!board)
        return res
          .status(401)
          .json({ message: "Access denied or board not found." });

      const column = board.columns.id(columnId);
      if (!column)
        return res.status(404).json({ message: "Column not found." });

      board.columns.pull(columnId);
      await board.save();

      await LogActivity({
        boardId,
        userId: req.user.id,
        actionType: "STAGE DELETED",
        entityTitle: column.title,
        details: `deleted a stage in ${board.title}`,
      });

      req.app
        .get("io")
        .to(boardId)
        .emit("refresh_board", { senderId: req.user.id });

      res.status(200).json(board);
    } catch (err) {
      res
        .status(500)
        .json({ message: "Error deleting column", error: err.message });
    }
  },
);

// handling for the creation of a new card
router.post(
  "/:boardId/column/:columnId/card",
  authMiddleware,
  async (req, res) => {
    try {
      const { boardId, columnId } = req.params;
      const {
        title,
        description,
        color,
        priority,
        status,
        creatorInitials,
        dueDate,
      } = req.body;

      const cardData = {
        title,
        description,
        color,
        priority,
        status,
        creatorInitials,
        ...(dueDate !== undefined ? { dueDate } : {}),
      };

      if (!title) {
        return res.status(400).json({ message: "Card title is required." });
      }

      const updatedBoard = await Board.findOneAndUpdate(
        {
          _id: boardId,
          ...hasAccess(req.user.id),
          "columns._id": columnId,
        },
        { $push: { "columns.$.cards": cardData } },
        { new: true },
      );

      if (!updatedBoard) {
        return res
          .status(403)
          .json({ message: "Access denied or board/column not found." });
      }

      const column = await updatedBoard.columns.id(columnId);

      await LogActivity({
        boardId,
        userId: req.user.id,
        actionType: "TASK CREATED",
        entityTitle: title,
        details: `added a task in ${column.title}`,
      });

      req.app
        .get("io")
        .to(boardId)
        .emit("refresh_board", { senderId: req.user.id });

      res.status(200).json(updatedBoard);
    } catch (err) {
      res
        .status(500)
        .json({ message: "Error adding card", error: err.message });
    }
  },
);

// handling for the updating of a card
router.put(
  "/:boardId/column/:columnId/card/:cardId",
  authMiddleware,
  async (req, res) => {
    try {
      const { boardId, columnId, cardId } = req.params;
      const { title, description, priority, status, color, dueDate } = req.body;

      const board = await Board.findOne({
        _id: boardId,
        ...hasAccess(req.user.id),
      });
      if (!board)
        return res
          .status(403)
          .json({ message: "Access denied or board not found." });

      const column = board.columns.id(columnId);
      if (!column)
        return res.status(404).json({ message: "Column not found." });

      const card = column.cards.id(cardId);
      if (!card) return res.status(404).json({ message: "Card not found." });

      if (title !== undefined) card.title = title;
      if (description !== undefined) card.description = description;
      if (priority !== undefined) card.priority = priority;
      if (status !== undefined) card.status = status;
      if (color !== undefined) card.color = color;
      if (dueDate !== undefined) card.dueDate = dueDate;

      await board.save();

      await LogActivity({
        boardId,
        userId: req.user.id,
        actionType: "TASK UPDATED",
        entityTitle: title,
        details: `updated a task in ${column.title}`,
      });

      req.app
        .get("io")
        .to(boardId)
        .emit("refresh_board", { senderId: req.user.id });

      res.status(200).json(board);
    } catch (err) {
      res
        .status(500)
        .json({ message: "Error updating card", error: err.message });
    }
  },
);

// handling for deleting a card
router.delete(
  "/:boardId/column/:columnId/card/:cardId",
  authMiddleware,
  async (req, res) => {
    try {
      const { boardId, columnId, cardId } = req.params;

      const board = await Board.findOne({
        _id: boardId,
        ...hasAccess(req.user.id),
      });

      if (!board)
        return res
          .status(403)
          .json({ message: "Access denied or board not found." });

      const column = board.columns.id(columnId);
      if (!column)
        return res.status(404).json({ message: "Column not found." });

      const cardToDelete = column.cards.id(cardId);

      column.cards.pull(cardId);
      await board.save();

      await LogActivity({
        boardId,
        userId: req.user.id,
        actionType: "TASK DELETED",
        entityTitle: cardToDelete.title,
        details: `deleted a task in ${column.title}`,
      });

      req.app
        .get("io")
        .to(boardId)
        .emit("refresh_board", { senderId: req.user.id });

      res.status(200).json(board);
    } catch (err) {
      res
        .status(500)
        .json({ message: "Error deleting card", error: err.message });
    }
  },
);

// handling for the moving of a card
router.put("/:boardId/move-card", authMiddleware, async (req, res) => {
  try {
    console.log("moving card");
    const { boardId } = req.params;
    const { destColumnId, cardId, newIndex } = req.body;

    const board = await Board.findOne({
      _id: boardId,
      ...hasAccess(req.user.id),
    });
    if (!board)
      return res
        .status(403)
        .json({ message: "Access denied or board not found" });

    const destColumn = board.columns.id(destColumnId);

    if (!destColumn) {
      return res.status(400).json({ message: "Invalid destination column" });
    }

    let actualSourceColumn = null;
    let cardIndex = -1;

    for (let col of board.columns) {
      cardIndex = col.cards.findIndex((card) => card._id.toString() === cardId);
      if (cardIndex !== -1) {
        actualSourceColumn = col;
        break;
      }
    }

    if (!actualSourceColumn || cardIndex === -1) {
      return res.status(404).json({ message: "Card not found in any column" });
    }

    const [movedCard] = actualSourceColumn.cards.splice(cardIndex, 1);

    destColumn.cards.splice(newIndex, 0, movedCard);

    await board.save();

    console.log("moving card");

    await LogActivity({
      boardId,
      userId: req.user.id,
      actionType: "TASK MOVED",
      entityTitle: movedCard.title,
      details: `moved a task to ${destColumn.title}`,
    });

    req.app.get("io").to(boardId).emit("card_moved", {
      boardId,
      sourceColumnId: actualSourceColumn._id,
      destColumnId,
      cardId,
      newIndex,
      senderId: req.user.id,
    });

    res.status(200).json(board);
  } catch (err) {
    res.status(500).json({ message: "Error moving card", error: err.message });
  }
});

module.exports = router;
