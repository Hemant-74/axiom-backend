const express = require("express");
const router = express.Router();
const User = require("../models/userSchema");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");

// rate limiting configuration
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  message: {
    error: "Too many authentication attempts from this IP. Please try again after 15 minutes."
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Register a new user
router.post('/register', authLimiter, async (req, res) => {
  try {
    const { username, email, firstName, lastName, password } = req.body;
    const user = new User({ username, email, firstName, lastName, password });
    await user.save();

    // generating token
    const token = jwt.sign(
      {id : user._id},
      process.env.JWT_SECRET || 'secret123',
      {expiresIn : '1d'}
    );

    res.status(201).json({
      token,
      user : {
        id : user._id,
        username : user.username,
        firstName : user.firstName,
        lastName : user.lastName,
      }
    })
  }catch (err) {
    res.status(400).json({error : 'Username or Email already exists or invalid data.' });
  }
});

// Login a user
router.post('/login', authLimiter, async (req, res) => {
  try {
    const {username , password} = req.body;
    const user = await User.findOne({username});

    if(!user || !user.comparePassword(password)){
      return res.status(401).json({ message: 'Invalid credentials.'});
    }

    const token = jwt.sign({id: user._id}, process.env.JWT_SECRET || 'secret123' , {expiresIn: '1d'});
    res.json({
      token,
      user : {
        id : user._id,
        username : user.username,
        firstName : user.firstName,
        lastName : user.lastName,
      }
    });
  }catch (err) {
    res.status(500).json({ error : err.message})
  }
});

module.exports = router;