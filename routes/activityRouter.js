const express = require("express");
const router = express.Router();
const ActivityLog = require("../models/activityLogSchema");
const authMiddleware = require("../middleware/authMiddleware");

// handling for the fetching of all the activity loginUser

router.get('/:boardId/logs', authMiddleware, async (req, res) => {
  try {
    const { boardId } = req.params;
    const logs = await ActivityLog.find({boardId})
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('userId', 'firstName lastName username')
      .lean();

      res.status(200).json(logs);
  } catch (err) {
    res.status(500).json({ message: 'Error fetching activity logs' , error: err.message});
  }
});

module.exports = router;