// index.js
const express = require('express');
const cors = require('cors');
const { MongoClient, ObjectId, ServerApiVersion } = require('mongodb');
const admin = require("firebase-admin");
const serviceAccount = require("./serviceKey.json"); // your Firebase credentials
const fs = require('fs');
const path = require('path');

// Initialize Firebase Admin
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

//7tXENUhuOXoAHc3x

// MongoDB connection
const uri = "mongodb+srv://edu_db:hyXtASxu08XljHll@cluster0.97gx72r.mongodb.net/?appName=Cluster0";
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

const app = express();
const port = 3000;

// Middleware like 
app.use(cors());
app.use(express.json());

// Firebase Token verification middleware
const verifyToken = async (req, res, next) => {
  const authorization = req.headers?.authorization;
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Unauthorized access token. Token not found!" });
  }

  const token = authorization.split(" ")[1];
  try {
    const decodedUser = await admin.auth().verifyIdToken(token);
    req.decodedUserEmail = decodedUser.email;
    next();
  } catch (error) {
    return res.status(401).json({ message: "Unauthorized access token." });
  }
};

// Main function
async function run() {
  try {
    await client.connect();
    console.log("Successfully connected to MongoDB Atlas!");

    const db = client.db("edu_db");
    const coursesCollection = db.collection("courses");
    const usersCollection = db.collection("users");
    const enrollmentsCollection = db.collection("enrollments");

    // =======================
    // API Routes
    // =======================

    // Get all courses
    app.get("/courses", async (req, res) => {
      try {
        const category = req.query.category;
        const isFeatured = req.query.featured === 'true';
        let query = {};
        if (category) query.category = category;
        if (req.query.featured !== undefined) query.isFeatured = isFeatured;

        const courses = await coursesCollection.find(query).toArray();
        res.json(courses);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    // Get single course
    app.get("/courses/:id", async (req, res) => {
      try {
        const id = req.params.id;
        const course = await coursesCollection.findOne({ _id: new ObjectId(id) });
        if (!course) return res.status(404).json({ message: "Course not found" });
        res.json(course);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    // Add new course
    app.post("/courses", verifyToken, async (req, res) => {
      try {
        const course = req.body;
        course.instructorEmail = req.decodedUserEmail;
        course.createdAt = new Date();
        const result = await coursesCollection.insertOne(course);
        res.status(201).json(result);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    // Update course
    app.put("/courses/:id", verifyToken, async (req, res) => {
      try {
        const id = req.params.id;
        const updatedCourse = req.body;

        const course = await coursesCollection.findOne({ _id: new ObjectId(id) });
        if (!course) return res.status(404).json({ message: "Course not found" });
        if (course.instructorEmail !== req.decodedUserEmail) {
          return res.status(403).json({ message: "Forbidden: You can only update your own courses" });
        }

        const result = await coursesCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: updatedCourse }
        );

        res.json(result);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    // Delete course
    app.delete("/courses/:id", verifyToken, async (req, res) => {
      try {
        const id = req.params.id;
        const course = await coursesCollection.findOne({ _id: new ObjectId(id) });
        if (!course) return res.status(404).json({ message: "Course not found" });
        if (course.instructorEmail !== req.decodedUserEmail) {
          return res.status(403).json({ message: "Forbidden: You can only delete your own courses" });
        }

        const result = await coursesCollection.deleteOne({ _id: new ObjectId(id) });
        res.json(result);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    // Get courses by instructor
    app.get("/my-courses", verifyToken, async (req, res) => {
      try {
        const email = req.decodedUserEmail;
        const courses = await coursesCollection.find({ instructorEmail: email }).toArray();
        res.json(courses);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    // Enroll in a course
    app.post("/enrollments", verifyToken, async (req, res) => {
      try {
        const { courseId } = req.body;
        const studentEmail = req.decodedUserEmail;

        const existingEnrollment = await enrollmentsCollection.findOne({
          studentEmail,
          courseId: new ObjectId(courseId)
        });

        if (existingEnrollment) return res.status(400).json({ message: "Already enrolled in this course" });

        const enrollment = {
          studentEmail,
          courseId: new ObjectId(courseId),
          enrolledAt: new Date(),
          progress: 0
        };

        const result = await enrollmentsCollection.insertOne(enrollment);
        res.status(201).json(result);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    // Get enrolled courses for a student
    app.get("/my-enrollments", verifyToken, async (req, res) => {
      try {
        const email = req.decodedUserEmail;
        const enrollments = await enrollmentsCollection.find({ studentEmail: email }).toArray();
        const courseIds = enrollments.map(e => e.courseId);
        const courses = await coursesCollection.find({ _id: { $in: courseIds } }).toArray();
        res.json(courses);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    // Users routes
    app.post("/users", async (req, res) => {
      try {
        const user = req.body;
        const existingUser = await usersCollection.findOne({ email: user.email });
        if (existingUser) return res.json(existingUser);
        const result = await usersCollection.insertOne(user);
        res.status(201).json(result);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    app.get("/users/:email", async (req, res) => {
      try {
        const email = req.params.email;
        const user = await usersCollection.findOne({ email });
        if (!user) return res.status(404).json({ message: "User not found" });
        res.json(user);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    app.put("/users/:email", async (req, res) => {
      try {
        const email = req.params.email;
        const updatedUser = req.body;
        const result = await usersCollection.updateOne(
          { email },
          { $set: updatedUser },
          { upsert: true }
        );
        res.json(result);
      } catch (error) {
        res.status(500).json({ message: error.message });
      }
    });

    // Root endpoint
    app.get("/", (req, res) => {
      res.send("Eduverse Server is running!");
    });

    // Start server
    app.listen(port, () => {
      console.log(`Server running on port ${port}`);
    });

  } catch (error) {
    console.error("Failed to connect to MongoDB", error);
    process.exit(1);
  }
}

run().catch(console.dir);

app.get("/", (req, res) => {
    res.send("Server is running fine!");
  });
  
  app.listen(port, () => {
    console.log(`Server is listening on port ${port}`);
  });
  
