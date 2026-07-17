const ActivityLog = require("../models/activityLogSchema");

const LogActivity = async ({boardId, userId, actionType, entityTitle, details = ""}) => {
  try {
    await ActivityLog.create({
      boardId,
      userId,
      actionType,
      entityTitle,
      details
    })
  } catch (err) {
    console.error("Activity Logger Error:", err);
  }
};

module.exports = LogActivity;