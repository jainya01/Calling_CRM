import dotenv from "dotenv";
import express from "express";
import fs from "fs";
import multer from "multer";
import path from "path";
import jwt from "jsonwebtoken";
import ExcelJS from "exceljs";
import csvParser from "csv-parser";
import bcrypt from "bcrypt";
import pool from "../config/db.js";
import authenticate from "../middleware/auth.js";
import asyncHandler from "../config/asyncHandler.js";
import autoAssignLeads from "../services/autoAssignLeads.js";
import assignCustomerLeads from "../controllers/customerController.js";
import redisClient from "../config/redisClient.js";
import ami from "../config/asterisk.js";

dotenv.config();
const router = express.Router();

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "uploads");
  },

  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({ storage });

router.post(
  "/adminlogin",
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
      const error = new Error("Email and password are required");
      error.statusCode = 400;
      throw error;
    }

    const [rows] = await pool.execute(
      "SELECT id, email, password, role FROM admin WHERE email = ?",
      [email],
    );

    if (rows.length === 0) {
      const error = new Error("Invalid credentials");
      error.statusCode = 401;
      throw error;
    }

    const admin = rows[0];
    const isMatch = await bcrypt.compare(password, admin.password);

    if (!isMatch) {
      const error = new Error("Invalid credentials");
      error.statusCode = 401;
      throw error;
    }

    if (admin.role !== "admin") {
      const error = new Error("You are not allowed to login as admin");
      error.statusCode = 403;
      throw error;
    }

    const token = jwt.sign(
      {
        id: admin.id,
        email: admin.email,
        role: admin.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: "9h" },
    );

    return res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      role: admin.role,
      id: admin.id,
      email: admin.email,
    });
  }),
);

router.post(
  "/callerlogin",
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
      const error = new Error("Email and password are required");
      error.statusCode = 400;
      throw error;
    }

    const [rows] = await pool.execute(
      "SELECT id, email, password, role FROM caller WHERE email = ?",
      [email],
    );

    if (rows.length === 0) {
      const error = new Error("Invalid credentials");
      error.statusCode = 401;
      throw error;
    }

    const caller = rows[0];

    const isMatch = await bcrypt.compare(password, caller.password);

    if (!isMatch) {
      const error = new Error("Invalid credentials");
      error.statusCode = 401;
      throw error;
    }

    if (caller.role !== "caller") {
      const error = new Error("You are not allowed to login");
      error.statusCode = 403;
      throw error;
    }

    const token = jwt.sign(
      {
        id: caller.id,
        email: caller.email,
        role: caller.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: "12h" },
    );

    return res.status(200).json({
      success: true,
      message: "Login successful",
      token,
      role: caller.role,
      id: caller.id,
      email: caller.email,
    });
  }),
);

router.post(
  "/adminpost",
  asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      const error = new Error("All fields are required");
      error.statusCode = 400;
      throw error;
    }

    const [existingAdmin] = await pool.execute(
      "SELECT id FROM admin WHERE email = ?",
      [email],
    );

    if (existingAdmin.length > 0) {
      const error = new Error("Email already exists");
      error.statusCode = 409;
      throw error;
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [result] = await pool.execute(
      "INSERT INTO admin (name, email, password) VALUES (?, ?, ?)",
      [name, email, hashedPassword],
    );

    await redisClient.del("crm1:admindata:all");

    return res.status(201).json({
      success: true,
      message: "Admin added successfully",
      insertedId: result.insertId,
    });
  }),
);

router.get(
  "/alladmindata",
  authenticate,
  asyncHandler(async (req, res) => {
    const cacheKey = "crm1:admindata:all";
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL = "SELECT id, name, email, role FROM admin LIMIT 50";
    const [result] = await pool.execute(SQL);

    if (!result || result.length === 0) {
      const error = new Error("No admin data found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "Data fetched successfully",
      count: result.length,
      result,
    };

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

router.delete(
  "/admindelete/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const SQL = "DELETE FROM admin WHERE id = ?";
    const [result] = await pool.execute(SQL, [id]);

    if (result.affectedRows <= 0) {
      const error = new Error("Data delete failed or not found");
      error.statusCode = 404;
      throw error;
    }

    await redisClient.del("crm1:admindata:all");

    return res.status(200).json({
      success: true,
      message: "data deleted successfully",
      result,
    });
  }),
);

router.put(
  "/adminupdate/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { email, password } = req.body;

    const hashedPassword = password ? await bcrypt.hash(password, 10) : null;

    const SQL = password
      ? "UPDATE admin SET email = ?, password = ? WHERE id = ?"
      : "UPDATE admin SET email = ? WHERE id = ?";

    const params = password ? [email, hashedPassword, id] : [email, id];

    const [result] = await pool.execute(SQL, params);

    if (result.affectedRows === 0) {
      const error = new Error("Admin not found or not updated");
      error.statusCode = 404;
      throw error;
    }

    await redisClient.del("crm1:admindata:all");

    return res.status(200).json({
      success: true,
      message: "Updated successfully",
      result,
    });
  }),
);

router.get(
  "/allcustomers",
  asyncHandler(async (req, res) => {
    const cacheKey = "crm1:allcustomers:all";
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL = `
    SELECT
      customers.id,
      customers.name,
      customers.phone,
      customers.service,
      customers.status,
      customers.customer_type,
      customers.current_status,
      DATE_FORMAT(customers.schedule_date, '%Y-%m-%d') AS schedule_date,
      customers.schedule_time,
      customers.call_count,
      customers.caller_id,
      customers.state,
      customers.district,
      customers.created_at,
      customers.last_call_at,
      caller.fullname
      FROM customers
      LEFT JOIN caller
      ON customers.caller_id = caller.id ORDER BY customers.id DESC`;

    const [result] = await pool.execute(SQL);

    if (result.length <= 0) {
      const error = new Error("data not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "data fetched successfully",
      count: result.length,
      result,
    };

    await redisClient.setEx(cacheKey, 60, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

router.get(
  "/allcustomersdata",
  authenticate,
  asyncHandler(async (req, res) => {
    const cacheKey = `crm1:bulkcustomers:all`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL = "SELECT name, phone, service, status, caller_id FROM customers";
    const [result] = await pool.execute(SQL);

    if (result.length <= 0) {
      const error = new Error("data not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "data fetched successfully",
      count: result.length,
      result,
    };

    await redisClient.setEx(cacheKey, 300, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

// callers

router.post(
  "/callerspost",
  authenticate,
  upload.fields([
    { name: "high_school_certificate", maxCount: 1 },
    { name: "intermediate_certificate", maxCount: 1 },
    { name: "graduation_certificate", maxCount: 1 },
    { name: "postgraduate_certificate", maxCount: 1 },
    { name: "resume", maxCount: 1 },
    { name: "bank_passbook", maxCount: 1 },
    { name: "aadhaar_card", maxCount: 1 },
    { name: "pan_card", maxCount: 1 },
    { name: "passport", maxCount: 1 },
    { name: "passport_size_photo", maxCount: 1 },
  ]),
  asyncHandler(async (req, res) => {
    const {
      fullname,
      phone,
      alternate_phone,
      email,
      password,
      status,
      notes,
      aadhaar_number,
      pan_number,
      passport_number,
    } = req.body;

    if (!fullname || !phone || !email || !password || !status) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    const [existing] = await pool.execute(
      "SELECT id FROM caller WHERE email = ?",
      [email],
    );

    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: "Email already exists",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const high_school_certificate =
      req.files?.high_school_certificate?.[0]?.filename || null;

    const intermediate_certificate =
      req.files?.intermediate_certificate?.[0]?.filename || null;

    const graduation_certificate =
      req.files?.graduation_certificate?.[0]?.filename || null;

    const postgraduate_certificate =
      req.files?.postgraduate_certificate?.[0]?.filename || null;

    const resume = req.files?.resume?.[0]?.filename || null;
    const bank_passbook = req.files?.bank_passbook?.[0]?.filename || null;
    const aadhaar_card = req.files?.aadhaar_card?.[0]?.filename || null;
    const pan_card = req.files?.pan_card?.[0]?.filename || null;
    const passport = req.files?.passport?.[0]?.filename || null;
    const passport_size_photo =
      req.files?.passport_size_photo?.[0]?.filename || null;

    const [result] = await pool.execute(
      `INSERT INTO caller (
        fullname,
        phone,
        alternate_phone,
        email,
        password,
        status,
        notes,
        aadhaar_number,
        pan_number,
        passport_number,
        high_school_certificate,
        intermediate_certificate,
        graduation_certificate,
        postgraduate_certificate,
        resume,
        bank_passbook,
        aadhaar_card,
        pan_card,
        passport,
        passport_size_photo
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        fullname,
        phone,
        alternate_phone || null,
        email,
        hashedPassword,
        status,
        notes || null,
        aadhaar_number || null,
        pan_number || null,
        passport_number || null,
        high_school_certificate,
        intermediate_certificate,
        graduation_certificate,
        postgraduate_certificate,
        resume,
        bank_passbook,
        aadhaar_card,
        pan_card,
        passport,
        passport_size_photo,
      ],
    );

    await redisClient.del("crm1:allcallers:all");

    return res.status(201).json({
      success: true,
      message: "Caller created successfully",
      callerId: result.insertId,
    });
  }),
);

router.put(
  "/callerupdate/:id",
  authenticate,
  upload.fields([
    { name: "high_school_certificate", maxCount: 1 },
    { name: "intermediate_certificate", maxCount: 1 },
    { name: "graduation_certificate", maxCount: 1 },
    { name: "postgraduate_certificate", maxCount: 1 },
    { name: "resume", maxCount: 1 },
    { name: "bank_passbook", maxCount: 1 },
    { name: "aadhaar_card", maxCount: 1 },
    { name: "pan_card", maxCount: 1 },
    { name: "passport", maxCount: 1 },
    { name: "passport_size_photo", maxCount: 1 },
  ]),
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const {
      fullname,
      phone,
      alternate_phone,
      email,
      status,
      password,
      notes,
      aadhaar_number,
      pan_number,
      passport_number,
    } = req.body;

    if (!fullname || !phone || !email || !status) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    let query = `
      UPDATE caller SET
      fullname = ?,
      phone = ?,
      alternate_phone = ?,
      email = ?,
      status = ?,
      notes = ?,
      aadhaar_number = ?,
      pan_number = ?,
      passport_number = ?
    `;

    let values = [
      fullname,
      phone,
      alternate_phone || null,
      email,
      status,
      notes || null,
      aadhaar_number || null,
      pan_number || null,
      passport_number || null,
    ];

    if (password && password.trim() !== "") {
      const hashedPassword = await bcrypt.hash(password, 10);
      query += `, password = ?`;
      values.push(hashedPassword);
    }

    const files = req.files || {};

    if (files.high_school_certificate) {
      query += `, high_school_certificate = ?`;
      values.push(files.high_school_certificate[0].filename);
    }

    if (files.intermediate_certificate) {
      query += `, intermediate_certificate = ?`;
      values.push(files.intermediate_certificate[0].filename);
    }

    if (files.graduation_certificate) {
      query += `, graduation_certificate = ?`;
      values.push(files.graduation_certificate[0].filename);
    }

    if (files.postgraduate_certificate) {
      query += `, postgraduate_certificate = ?`;
      values.push(files.postgraduate_certificate[0].filename);
    }

    if (files.resume) {
      query += `, resume = ?`;
      values.push(files.resume[0].filename);
    }

    if (files.bank_passbook) {
      query += `, bank_passbook = ?`;
      values.push(files.bank_passbook[0].filename);
    }

    if (files.aadhaar_card) {
      query += `, aadhaar_card = ?`;
      values.push(files.aadhaar_card[0].filename);
    }

    if (files.pan_card) {
      query += `, pan_card = ?`;
      values.push(files.pan_card[0].filename);
    }

    if (files.passport) {
      query += `, passport = ?`;
      values.push(files.passport[0].filename);
    }

    if (files.passport_size_photo) {
      query += `, passport_size_photo = ?`;
      values.push(files.passport_size_photo[0].filename);
    }

    query += ` WHERE id = ?`;
    values.push(id);

    const [result] = await pool.execute(query, values);

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Caller not found",
      });
    }

    await redisClient.del(`crm1:somecallers:${id}`);
    await redisClient.del("crm1:allcallers:all");

    return res.status(200).json({
      success: true,
      message: "Caller updated successfully",
    });
  }),
);

router.delete(
  "/callerdelete/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const callerId = Number(req.params.id);

    const [caller] = await pool.execute(
      `SELECT
        high_school_certificate,
        intermediate_certificate,
        graduation_certificate,
        postgraduate_certificate,
        resume,
        aadhaar_card,
        pan_card,
        passport,
        passport_size_photo
      FROM caller
      WHERE id = ?`,
      [callerId],
    );

    if (caller.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Caller not found",
      });
    }

    const documents = caller[0];
    const documentFields = [
      "high_school_certificate",
      "intermediate_certificate",
      "graduation_certificate",
      "postgraduate_certificate",
      "resume",
      "aadhaar_card",
      "pan_card",
      "passport",
      "passport_size_photo",
    ];

    for (const field of documentFields) {
      const fileName = documents[field];
      if (!fileName) continue;

      const filePath = path.join(process.cwd(), "./uploads", fileName);

      try {
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        } else {
          console.log(`File not found: ${filePath}`);
        }
      } catch (err) {
        console.error(`Failed to delete ${fileName}`, err);
      }
    }

    await pool.execute(
      `UPDATE customers
       SET caller_id = NULL
       WHERE caller_id = ?`,
      [callerId],
    );

    const [result] = await pool.execute("DELETE FROM caller WHERE id = ?", [
      callerId,
    ]);

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Caller not found",
      });
    }

    await redisClient.del(`crm1:somecallers:${callerId}`);
    await redisClient.del("crm1:allcallers:all");

    return res.status(200).json({
      success: true,
      message: "Caller deleted successfully",
    });
  }),
);

router.get(
  "/allcallers",
  asyncHandler(async (req, res) => {
    const cacheKey = `crm1:allcallers:all`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL =
      "SELECT id, fullname, phone, alternate_phone, email, role, status, notes, created_at FROM caller ORDER BY id DESC LIMIT 20";

    const [result] = await pool.execute(SQL);

    if (result.length === 0) {
      const error = new Error("Caller not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "Data fetched successfully",
      count: result.length,
      data: result,
    };

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

router.get(
  "/somecallers/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const cacheKey = `crm1:somecallers:${id}`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL =
      "SELECT id, fullname, phone, alternate_phone, email, role, status, notes, aadhaar_number, pan_number, passport_number FROM caller WHERE id = ?";

    const [result] = await pool.execute(SQL, [id]);

    if (result.length === 0) {
      const error = new Error("Caller not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "Data fetched successfully",
      data: result[0],
    };

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

// status

router.get(
  "/allstatusdata",
  authenticate,
  asyncHandler(async (req, res) => {
    const cacheKey = `crm1:allstatusdata:all`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL =
      "SELECT id, status_name, status, notes FROM status ORDER BY id DESC LIMIT 20";
    const [result] = await pool.execute(SQL);

    if (result.affectedRows <= 0) {
      const error = new Error("data not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "data fetched successfully",
      count: result.length,
      result,
    };

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

router.post(
  "/statuspost",
  authenticate,
  asyncHandler(async (req, res) => {
    const { status_name, status, notes } = req.body;

    if (!status_name || !status) {
      const error = new Error("All fields are required");
      error.statusCode = 400;
      throw error;
    }

    const [result] = await pool.execute(
      "INSERT INTO status (status_name, status, notes) VALUES (?, ?, ?)",
      [status_name, status, notes],
    );

    await redisClient.del("crm1:allstatusdata:all");

    return res.status(201).json({
      success: true,
      message: "Status created successfully",
      serviceId: result.insertId,
    });
  }),
);

router.put(
  "/statusupdate/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status_name, status, notes } = req.body;

    if (!status_name || !status) {
      const error = new Error("All fields are required");
      error.statusCode = 400;
      throw error;
    }

    const query = `
      UPDATE status
      SET status_name = ?, status = ?, notes = ?
      WHERE id = ?
    `;

    const [result] = await pool.execute(query, [
      status_name,
      status,
      notes,
      id,
    ]);

    if (result.affectedRows === 0) {
      const error = new Error("Service not found or not updated");
      error.statusCode = 404;
      throw error;
    }

    await redisClient.del(`crm1:somestatus:${id}`);
    await redisClient.del("crm1:allstatusdata:all");

    return res.status(200).json({
      success: true,
      message: "Status updated successfully",
      result,
    });
  }),
);

router.delete(
  "/statusdelete/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [status] = await pool.execute("SELECT * FROM status WHERE id = ?", [
      id,
    ]);

    if (status.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Status not found",
      });
    }

    if (status[0].status_name === "Follow-up Pending") {
      return res.status(400).json({
        success: false,
        message:
          "This lead status is used for scheduling follow-ups in caller dashboard. You cannot delete it.",
      });
    }

    const [result] = await pool.execute("DELETE FROM status WHERE id = ?", [
      id,
    ]);

    if (result.affectedRows <= 0) {
      return res.status(404).json({
        success: false,
        message: "Status not deleted",
      });
    }

    await redisClient.del(`crm1:somestatus:${id}`);
    await redisClient.del("crm1:allstatusdata:all");
    return res.status(200).json({
      success: true,
      message: "Status deleted successfully",
    });
  }),
);

router.get(
  "/somestatus/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const cacheKey = `crm1:somestatus:${id}`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL =
      "SELECT id, status_name, status, notes FROM status WHERE id = ?";
    const [result] = await pool.execute(SQL, [id]);

    if (result.affectedRows <= 0) {
      const error = new Error("data not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "data fetched successfully",
      result,
    };

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

// services

router.post(
  "/servicespost",
  authenticate,
  asyncHandler(async (req, res) => {
    const { service_name, sub_category, status, notes } = req.body;

    if (!service_name || !status) {
      const error = new Error("All fields are required");
      error.statusCode = 400;
      throw error;
    }

    const [result] = await pool.execute(
      "INSERT INTO services (service_name, sub_category, status, notes) VALUES (?, ?, ?, ?)",
      [service_name, sub_category, status, notes],
    );

    await redisClient.del("crm1:allservicesdata:all");

    return res.status(201).json({
      success: true,
      message: "Service created successfully",
      serviceId: result.insertId,
    });
  }),
);

router.put(
  "/servicesupdate/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { service_name, sub_category, status, notes } = req.body;

    if (!service_name || !status) {
      const error = new Error("All fields are required");
      error.statusCode = 400;
      throw error;
    }

    const query = `
      UPDATE services
      SET service_name = ?, sub_category = ?, status = ?, notes = ?
      WHERE id = ?
    `;

    const [result] = await pool.execute(query, [
      service_name,
      sub_category,
      status,
      notes,
      id,
    ]);

    if (result.affectedRows === 0) {
      const error = new Error("Service not found or not updated");
      error.statusCode = 404;
      throw error;
    }

    await redisClient.del(`crm1:someservices:${id}`);
    await redisClient.del("crm1:allservicesdata:all");

    return res.status(200).json({
      success: true,
      message: "Service updated successfully",
      result,
    });
  }),
);

router.delete(
  "/servicedelete/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const SQL = "DELETE FROM services WHERE id = ?";
    const [result] = await pool.execute(SQL, [id]);

    if (result.affectedRows <= 0) {
      const error = new Error("Service not deleted");
      error.statusCode = 404;
      throw error;
    }

    await redisClient.del(`crm1:someservices:${id}`);
    await redisClient.del("crm1:allservicesdata:all");

    return res.status(200).json({
      success: true,
      message: "data deleted successfully",
      result,
    });
  }),
);

router.get(
  "/allservicesdata",
  authenticate,
  asyncHandler(async (req, res) => {
    const cacheKey = `crm1:allservicesdata:all`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL =
      "SELECT id, service_name, sub_category, status, notes FROM services ORDER BY id DESC LIMIT 20";
    const [result] = await pool.execute(SQL);

    if (result.affectedRows <= 0) {
      const error = new Error("data not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "data fetched successfully",
      count: result.length,
      result,
    };

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

router.get(
  "/someservices/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const cacheKey = `crm1:someservices:${id}`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL =
      "SELECT id, service_name, sub_category, status, notes FROM services WHERE id = ?";
    const [result] = await pool.execute(SQL, [id]);

    if (result.affectedRows <= 0) {
      const error = new Error("data not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "data fetched successfully",
      result,
    };

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

// customers

const EXPECTED_HEADERS = ["srno", "name", "phone", "source"];
const FORMAT_ERROR =
  "Please upload a correct format file (Sr No, Name, Phone, Source)";

// "Sr No", "sr_no", "Sr. No" and "SR NO" all become "srno"
const normalizeHeader = (h) =>
  String(h ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const isValidHeader = (headers) => {
  const list = Array.from(headers, normalizeHeader);
  while (list.length && !list[list.length - 1]) list.pop(); // ignore empty trailing columns
  return (
    list.length === EXPECTED_HEADERS.length &&
    EXPECTED_HEADERS.every((h, i) => list[i] === h)
  );
};

router.post(
  "/upload-stock",
  authenticate,
  upload.single("file"),
  async (req, res) => {
    let filePath;

    // delete the rejected file and send the error
    const rejectFile = (message = FORMAT_ERROR) => {
      if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
      return res.status(400).json({ message });
    };

    try {
      if (!req.file) {
        return res.status(400).json({ message: "No file uploaded" });
      }

      const uploadsDir = path.resolve("uploads");
      filePath = path.join(uploadsDir, req.file.filename);
      const ext = path.extname(req.file.originalname).toLowerCase();
      const values = [];

      const addRow = (name, phone, source) => {
        const cleanName = String(name ?? "").trim();
        const cleanPhone = String(phone ?? "").replace(/\D/g, "");
        if (!cleanName || !cleanPhone) return;
        values.push([
          cleanName,
          cleanPhone,
          String(source ?? "").trim() || null,
        ]);
      };

      if (ext === ".xlsx") {
        const workbook = new ExcelJS.Workbook();
        try {
          await workbook.xlsx.readFile(filePath);
        } catch {
          return rejectFile(); // damaged file or not really an .xlsx
        }

        const sheet = workbook.worksheets[0];
        if (!sheet) return rejectFile();

        const headers = [];
        sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, col) => {
          headers[col - 1] = cell.text;
        });
        if (!isValidHeader(headers)) return rejectFile();

        sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
          if (rowNumber === 1) return;
          addRow(row.getCell(2).text, row.getCell(3).text, row.getCell(4).text);
        });
      } else if (ext === ".csv") {
        let headers = [];
        const rows = await new Promise((resolve, reject) => {
          const data = [];
          fs.createReadStream(filePath)
            .pipe(
              csvParser({
                mapHeaders: ({ header }) => normalizeHeader(header),
              }),
            )
            .on("headers", (h) => (headers = h))
            .on("data", (row) => data.push(row))
            .on("end", () => resolve(data))
            .on("error", reject);
        });

        if (!isValidHeader(headers)) return rejectFile();

        rows.forEach((row) => addRow(row.name, row.phone, row.source));
      } else {
        return rejectFile("Only .xlsx and .csv files are allowed");
      }

      if (!values.length) return rejectFile("No valid rows found");

      // remove repeated phones inside the file (keeps the first one)
      const uniqueByPhone = new Map();
      values.forEach((row) => {
        if (!uniqueByPhone.has(row[1])) uniqueByPhone.set(row[1], row);
      });

      // remove phones already in the database
      const [existing] = await pool.query(
        "SELECT phone FROM customers WHERE phone IN (?)",
        [[...uniqueByPhone.keys()]],
      );
      existing.forEach(({ phone }) => uniqueByPhone.delete(String(phone)));

      const newRows = [...uniqueByPhone.values()];
      const duplicates = values.length - newRows.length;

      if (!newRows.length) {
        return rejectFile(
          "All phone numbers already exist. Nothing was added.",
        );
      }

      await pool.query("INSERT INTO customers (name, phone, source) VALUES ?", [
        newRows,
      ]);

      // remove older files only after the new one is accepted
      fs.readdirSync(uploadsDir).forEach((file) => {
        const fileExt = path.extname(file).toLowerCase();
        if (file !== req.file.filename && [".xlsx", ".csv"].includes(fileExt)) {
          fs.unlinkSync(path.join(uploadsDir, file));
        }
      });

      await autoAssignLeads();
      await redisClient.del("crm1:allcustomers:all");
      await redisClient.del("crm1:bulkcustomers:all");

      return res.json({
        success: true,
        message: `${newRows.length} added, ${duplicates} duplicates skipped`,
        rowsInserted: newRows.length,
        duplicatesSkipped: duplicates,
        file: req.file.filename,
      });
    } catch (err) {
      console.error("UPLOAD ERROR:", err);
      return res
        .status(500)
        .json({ message: "Upload failed", details: err.message });
    }
  },
);

router.post(
  "/customerspost",
  authenticate,
  asyncHandler(async (req, res) => {
    const {
      name,
      phone,
      alternate_phone,
      customer_type,
      customer_status,
      status,
      service,
      address,
      notes,
    } = req.body;

    const SQL =
      "INSERT INTO customers(name, phone, alternate_phone, customer_type, customer_status, status, service, address, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
    const [result] = await pool.execute(SQL, [
      name,
      phone,
      alternate_phone,
      customer_type,
      customer_status,
      status,
      service,
      address,
      notes,
    ]);

    if (result.affectedRows <= 0) {
      const error = new Error("data not posted");
      error.statusCode = 404;
      throw error;
    }

    await redisClient.del("crm1:allcustomers:all");

    return res.status(200).json({
      success: true,
      message: "data post successfully",
      result,
    });
  }),
);

router.delete(
  "/customersdelete/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const SQL = "DELETE FROM customers WHERE id = ?";
    const [result] = await pool.execute(SQL, [id]);

    if (result.affectedRows <= 0) {
      const error = new Error("not not deleted");
      error.statusCode = 404;
      throw error;
    }

    await redisClient.del(`crm1:somecustomers:${id}`);
    await redisClient.del("crm1:allcustomers:all");

    return res.status(200).json({
      success: true,
      message: "data deleted successfully",
      result,
    });
  }),
);

router.put(
  "/customersupdate/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const {
      name,
      phone,
      alternate_phone,
      customer_type,
      customer_status,
      service,
      address,
      notes,
    } = req.body;

    const SQL =
      "UPDATE customers SET name = ?, phone = ?, alternate_phone = ?, customer_type = ?, customer_status = ?, service = ?, address = ?, notes = ? WHERE id = ?";

    const [result] = await pool.execute(SQL, [
      name,
      phone,
      alternate_phone,
      customer_type,
      customer_status,
      service,
      address,
      notes,
      id,
    ]);

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Data not found or not updated",
      });
    }

    await redisClient.del(`crm1:somecustomers:${id}`);
    await redisClient.del("crm1:allcustomers:all");

    return res.status(200).json({
      success: true,
      message: "Data updated successfully",
      result,
    });
  }),
);

router.get(
  "/somecustomers/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const cacheKey = `crm1:somecustomers:${id}`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL =
      "SELECT id, name, phone, alternate_phone, customer_type, customer_status, service, address, notes FROM customers WHERE id = ?";
    const [result] = await pool.execute(SQL, [id]);

    if (result.length <= 0) {
      const error = new Error("data not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "data fetch successfully",
      result,
    };

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

router.post("/assign-custom-leads", authenticate, assignCustomerLeads);

router.post(
  "/caller-lead-post",
  authenticate,
  asyncHandler(async (req, res) => {
    const {
      customer_id,
      caller_id,
      name,
      call_status,
      call_duration,
      customer_type,
      customer_status,
      call_result,
      status,
      service,
      sub_category,
      district,
      state,
      notes,
      schedule_date,
      schedule_time,
      priority,
      reminder,
      reschedule_note,
    } = req.body;

    if (!customer_id || !caller_id || !call_status) {
      return res.status(400).json({
        success: false,
        message:
          "Please select one of the following options: Answered, Rejected, or Unanswered.",
      });
    }

    const customerId = Number(customer_id);
    const callerId = Number(caller_id);
    const scheduleDate = schedule_date?.trim() || null;
    const scheduleTime = schedule_time?.trim() || null;
    const priorityValue = priority?.trim() || null;
    const reminderValue = reminder?.trim() || null;
    const rescheduleNote = reschedule_note?.trim() || null;

    const [existingLog] = await pool.execute(
      `SELECT id
       FROM call_logs
       WHERE customer_id = ?
       AND caller_id = ?
       LIMIT 1`,
      [customerId, callerId],
    );

    if (existingLog.length > 0) {
      await pool.execute(
        `UPDATE call_logs
         SET
            call_status = ?,
            call_duration = ?,
            status = ?,
            service = ?,
            sub_category = ?,
            notes = ?,
            updated_at = NOW()
         WHERE id = ?`,
        [
          call_status || null,
          call_duration || 0,
          status || null,
          service || null,
          sub_category || null,
          notes || null,
          existingLog[0].id,
        ],
      );
    } else {
      await pool.execute(
        `INSERT INTO call_logs (
          customer_id,
          caller_id,
          call_status,
          call_duration,
          status,
          service,
          sub_category,
          notes
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          customerId,
          callerId,
          call_status || null,
          call_duration || 0,
          status || null,
          service || null,
          sub_category || null,
          notes || null,
        ],
      );
    }

    await pool.execute(
      `UPDATE customers
       SET
          name = COALESCE(NULLIF(?, ''), name),
          customer_type = COALESCE(NULLIF(?, ''), customer_type),
          customer_status = COALESCE(NULLIF(?, ''), customer_status),
          service = COALESCE(NULLIF(?, ''), service),
          district = COALESCE(NULLIF(?, ''), district),
          state = COALESCE(NULLIF(?, ''), state),
          call_result = ?,
          status = ?,
          notes = ?,
          schedule_date = ?,
          schedule_time = ?,
          priority = ?,
          reminder = ?,
          reschedule_note = ?,
          call_count = COALESCE(call_count,0) + 1,
          current_status = 'Completed',
          last_call_at = NOW()
       WHERE id = ?
       AND caller_id = ?`,
      [
        name ?? null,
        customer_type ?? null,
        customer_status ?? null,
        service ?? null,
        district ?? null,
        state ?? null,
        call_result || null,
        status || null,
        notes || null,
        scheduleDate,
        scheduleTime,
        priorityValue,
        reminderValue,
        rescheduleNote,
        customerId,
        callerId,
      ],
    );

    await pool.execute(
      `UPDATE caller
       SET status = 'Active'
       WHERE id = ?
       AND status = 'Inactive'`,
      [callerId],
    );

    await autoAssignLeads([callerId]);
    await redisClient.del("crm1:allcallers:all");
    await redisClient.del("crm1:allcustomers:all");
    return res.status(201).json({
      success: true,
      message: "Lead updated successfully",
    });
  }),
);

router.get(
  "/allcalllogs",
  asyncHandler(async (req, res) => {
    const SQL = `
    SELECT 
      c.id AS customer_id,
      c.status AS customer_status,
      c.caller_id AS caller_id,
      c.current_status,
      c.service,
      c.notes,
      c.assigned_at,

      cl.id AS call_log_id,
      cl.customer_id AS call_log_customer_id,
      cl.caller_id AS call_log_caller_id,
      cl.call_status,
      cl.call_duration,
      cl.status AS call_log_status,
      cl.created_at

      FROM customers c
      LEFT JOIN call_logs cl
        ON cl.customer_id = c.id
      WHERE c.assigned_at IS NOT NULL
      ORDER BY c.id DESC
  `;

    const [result] = await pool.execute(SQL);

    if (!result || result.length === 0) {
      const error = new Error("data not found");
      error.statusCode = 404;
      throw error;
    }

    return res.status(200).json({
      success: true,
      message: "data fetched successfully",
      count: result.length,
      result,
    });
  }),
);

router.post(
  "/download-completed-customers",
  authenticate,
  asyncHandler(async (req, res) => {
    const { selectedService, selectedStatus } = req.body;
    let query = `
      SELECT 
        name,
        phone,
        service,
        status,
        current_status
      FROM customers
      WHERE current_status = 'Completed'
    `;

    const values = [];

    if (selectedService) {
      query += ` AND service = ?`;
      values.push(selectedService);
    }

    if (selectedStatus) {
      query += ` AND status = ?`;
      values.push(selectedStatus);
    }

    const [rows] = await pool.execute(query, values);
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Customers");
    worksheet.columns = [
      { header: "Name", key: "name", width: 25 },
      { header: "Phone", key: "phone", width: 20 },
      { header: "Service", key: "service", width: 25 },
      { header: "Status", key: "status", width: 20 },
      { header: "Current Status", key: "current_status", width: 25 },
    ];

    worksheet.addRows(rows);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    res.setHeader(
      "Content-Disposition",
      'attachment; filename="Customers.xlsx"',
    );

    await workbook.xlsx.write(res);
    res.end();
  }),
);

// states and district

router.get(
  "/allindiadata",
  authenticate,
  asyncHandler(async (req, res) => {
    const cacheKey = `crm1:allindiadata:all`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL = `SELECT s.id AS state_id, s.name AS state_name, d.id AS district_id, d.name AS district_name FROM states AS s INNER JOIN districts AS d ON d.state_id = s.id ORDER BY s.name, d.name`;
    const [result] = await pool.execute(SQL);

    const response = {
      success: true,
      message: "data fetched successfully",
      count: result.length,
      result,
    };

    if (result.length === 0) {
      const error = new Error("data loaded failed");
      error.statusCode = 404;
      throw error;
    }

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

// Report download pdf & csv file

router.post(
  "/download-csv",
  authenticate,
  asyncHandler(async (req, res) => {
    const { callerIds, dateFilter, fromDate, toDate } = req.body;
    const params = [];
    let whereClause = `
      WHERE c.caller_id IS NOT NULL
      AND c.call_result IS NOT NULL
      AND (c.service IS NOT NULL OR c.service = 'Others')
    `;

    if (Array.isArray(callerIds) && callerIds.length > 0) {
      whereClause += `AND caller.id IN (${callerIds.map(() => "?").join(",")})`;
      params.push(...callerIds);
    }

    switch (dateFilter) {
      case "weekly":
        whereClause += `AND DATE(cl.created_at) BETWEEN DATE_SUB(CURDATE(), INTERVAL 7 DAY) AND CURDATE()`;
        break;

      case "halfYearly":
        whereClause += `AND DATE(cl.created_at) BETWEEN DATE_SUB(CURDATE(), INTERVAL 6 MONTH) AND CURDATE()`;
        break;

      case "yearly":
        whereClause += `AND DATE(cl.created_at) BETWEEN DATE_SUB(CURDATE(), INTERVAL 1 YEAR) AND CURDATE()`;
        break;

      case "custom":
        if (fromDate && toDate) {
          whereClause += `AND DATE(cl.created_at) BETWEEN ? AND ?`;
          params.push(fromDate, toDate);
        }
        break;

      default:
        whereClause += `AND DATE(cl.created_at) BETWEEN DATE_SUB(CURDATE(), INTERVAL 7 DAY) AND CURDATE()`;
    }

    const SQL = `SELECT caller.fullname, COUNT(cl.id) AS total_calls, SUM(CASE WHEN cl.status = 'Converted' THEN 1 ELSE 0 END) AS converted,
    COUNT(DISTINCT CASE WHEN c.status = 'Follow-up Pending' AND c.schedule_date IS NOT NULL AND c.schedule_time IS NOT NULL AND c.call_count < 5
    THEN c.id END) AS follow_ups, SUM(CASE WHEN c.call_result = 'Connected' THEN 1 ELSE 0 END) AS connected, SUM(CASE WHEN c.call_result = 'Busy' THEN 1
    ELSE 0 END) AS busy, SUM(CASE WHEN c.call_result = 'Rejected' THEN 1 ELSE 0 END) AS rejected, SUM(CASE WHEN c.call_result = 'Unanswered' THEN 1 ELSE 0 END) AS unanswered,
    SUM(CASE WHEN c.call_result = 'Call Back Requested' THEN 1 ELSE 0 END) AS call_back_requested, SUM(CASE WHEN c.call_result = 'Switched Off' THEN 1 ELSE 0 END) AS switched_off, SUM(CASE WHEN c.call_result = 'Out of Coverage' THEN 1 ELSE 0 END) AS out_of_coverage, SUM(CASE WHEN c.call_result = 'Wrong Number' THEN 1 ELSE 0 END) AS wrong_number, SUM(CASE WHEN c.call_result = 'DND/Not Interested' THEN 1 ELSE 0 END) AS dnd_not_interested FROM customers c INNER JOIN caller ON caller.id = c.caller_id
    LEFT JOIN call_logs cl ON cl.customer_id = c.id AND cl.caller_id = c.caller_id ${whereClause} GROUP BY caller.id, caller.fullname ORDER BY caller.fullname ASC`;

    const [customers] = await pool.execute(SQL, params);
    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet("Customers");
    worksheet.columns = [
      { header: "CALLER NAME", key: "fullname", width: 30 },
      { header: "TOTAL CALLS", key: "total_calls", width: 15 },
      { header: "CONVERTED", key: "converted", width: 15 },
      { header: "FOLLOW-UPS", key: "follow_ups", width: 15 },
      { header: "CONNECTED", key: "connected", width: 15 },
      { header: "BUSY", key: "busy", width: 15 },
      { header: "REJECTED", key: "rejected", width: 15 },
      { header: "UNANSWERED", key: "unanswered", width: 18 },
      { header: "CALL BACK REQUESTED", key: "call_back_requested", width: 25 },
      { header: "SWITCHED OFF", key: "switched_off", width: 18 },
      { header: "OUT OF COVERAGE", key: "out_of_coverage", width: 20 },
      { header: "WRONG NUMBER", key: "wrong_number", width: 18 },
      { header: "DND / NOT INTERESTED", key: "dnd_not_interested", width: 25 },
    ];

    worksheet.getRow(1).font = {
      bold: true,
      color: { argb: "FFFFFFFF" },
    };

    worksheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "4472C4" },
    };

    worksheet.getRow(1).alignment = {
      vertical: "middle",
      horizontal: "center",
    };

    customers.forEach((item) => worksheet.addRow(item));
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    res.setHeader(
      "Content-Disposition",
      'attachment; filename="Caller-Performance-Report.xlsx"',
    );

    await workbook.xlsx.write(res);
    res.end();
  }),
);

router.post(
  "/caller-performance-report",
  authenticate,
  asyncHandler(async (req, res) => {
    const { callerIds, dateFilter, fromDate, toDate } = req.body;
    const params = [];
    let whereClause = `WHERE c.caller_id IS NOT NULL AND c.call_result IS NOT NULL AND (c.service IS NOT NULL OR c.service = 'Others')`;

    if (Array.isArray(callerIds) && callerIds.length > 0) {
      whereClause += `AND caller.id IN (${callerIds.map(() => "?").join(",")})`;
      params.push(...callerIds);
    }

    switch (dateFilter) {
      case "weekly":
        whereClause += `AND DATE(cl.created_at) BETWEEN DATE_SUB(CURDATE(), INTERVAL 7 DAY) AND CURDATE()`;
        break;

      case "halfYearly":
        whereClause += `AND DATE(cl.created_at) BETWEEN DATE_SUB(CURDATE(), INTERVAL 6 MONTH) AND CURDATE()`;
        break;

      case "yearly":
        whereClause += `AND DATE(cl.created_at) BETWEEN DATE_SUB(CURDATE(), INTERVAL 1 YEAR) AND CURDATE()`;
        break;

      case "custom":
        if (fromDate && toDate) {
          whereClause += `AND DATE(cl.created_at) BETWEEN ? AND ?`;
          params.push(fromDate, toDate);
        }
        break;

      default:
        whereClause += `AND DATE(cl.created_at) BETWEEN DATE_SUB(CURDATE(), INTERVAL 7 DAY) AND CURDATE()`;
    }

    const SQL = `SELECT caller.id, caller.fullname, COUNT(cl.id) AS total_calls, SUM(CASE WHEN cl.status = 'Converted' THEN 1 ELSE 0 END) AS converted,
        COUNT(DISTINCT CASE WHEN c.status = 'Follow-up Pending' AND c.schedule_date IS NOT NULL AND c.schedule_time IS NOT NULL AND c.call_count < 5
        THEN c.id END) AS follow_ups, SUM(CASE WHEN c.call_result = 'Connected' THEN 1 ELSE 0 END) AS connected, SUM(CASE WHEN c.call_result = 'Busy' THEN 1
        ELSE 0 END) AS busy, SUM(CASE WHEN c.call_result = 'Rejected' THEN 1 ELSE 0 END) AS rejected, SUM(CASE WHEN c.call_result = 'Unanswered' THEN 1 ELSE 0
        END) AS unanswered, SUM(CASE WHEN c.call_result = 'Call Back Requested' THEN 1 ELSE 0 END) AS call_back_requested, SUM(CASE WHEN c.call_result = 'Switched Off' THEN 1
        ELSE 0 END) AS switched_off, SUM(CASE WHEN c.call_result = 'Out of Coverage' THEN 1 ELSE 0 END) AS out_of_coverage, SUM(CASE WHEN c.call_result = 'Wrong Number' THEN 1
        ELSE 0 END) AS wrong_number, SUM(CASE WHEN c.call_result = 'DND/Not Interested' THEN 1 ELSE 0 END) AS dnd_not_interested FROM customers c INNER JOIN caller ON caller.id = c.caller_id LEFT JOIN call_logs cl ON cl.customer_id = c.id AND cl.caller_id = c.caller_id ${whereClause} GROUP BY caller.id, caller.fullname ORDER BY caller.fullname ASC`;

    const [result] = await pool.execute(SQL, params);
    return res.status(200).json({
      success: true,
      message: "Caller performance report fetched successfully",
      count: result.length,
      result,
    });
  }),
);

// calling API

router.post(
  "/callingintegrationcreate",
  authenticate,
  asyncHandler(async (req, res) => {
    const {
      integration_type,
      provider_name,
      sip_server,
      sip_port,
      sip_username,
      sip_password,
      api_url,
      api_key,
      api_secret,
      callers_id,
      status,
      notes,
    } = req.body;

    const SQL = `
      INSERT INTO sip_providers (
        provider_name,
        sip_server,
        sip_port,
        sip_username,
        sip_password,
        api_url,
        api_key,
        api_secret,
        callers_id,
        status,
        notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const [result] = await pool.execute(SQL, [
      provider_name || null,
      sip_server || null,
      sip_port || null,
      sip_username || null,
      sip_password || null,
      api_url || null,
      api_key || null,
      api_secret || null,
      callers_id || null,
      status || "Active",
      notes || null,
    ]);

    await redisClient.del(`crm1:callingintegration:all`);
    res.status(201).json({
      success: true,
      message: "SIP Provider created successfully.",
      id: result.insertId,
    });
  }),
);

router.put(
  "/callingintegrationupdate/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const {
      integration_type,
      provider_name,
      sip_server,
      sip_port,
      sip_username,
      sip_password,
      api_url,
      api_key,
      api_secret,
      callers_id,
      status,
      notes,
    } = req.body;

    const sql = `
      UPDATE sip_providers
      SET
      integration_type = ?,
        provider_name = ?,
        sip_server = ?,
        sip_port = ?,
        sip_username = ?,
        sip_password = COALESCE(NULLIF(?, ''), sip_password),
        api_url = ?,
        api_key = ?,
        api_secret = ?,
        callers_id = ?,
        status = ?,
        notes = ?
      WHERE id = ?
    `;

    const values = [
      integration_type || "",
      provider_name || null,
      sip_server || null,
      sip_port || null,
      sip_username || null,
      sip_password || "",
      api_url || null,
      api_key || null,
      api_secret || null,
      callers_id || null,
      status || "Active",
      notes || null,
      id,
    ];

    const [result] = await pool.execute(sql, values);
    if (result.affectedRows === 0) {
      const error = new Error("SIP Provider not found.");
      error.statusCode = 404;
      throw error;
    }

    await redisClient.del(`crm1:callingintegration:all`);
    await redisClient.del(`crm1:somecalling:${id}`);
    res.status(200).json({
      success: true,
      message: "SIP Provider updated successfully.",
    });
  }),
);

router.get(
  "/callingintegrationget",
  authenticate,
  asyncHandler(async (req, res) => {
    const cacheKey = `crm1:callingintegration:all`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL = `SELECT id, integration_type, provider_name, sip_server, sip_port, sip_username, api_url, api_key, api_secret, callers_id, status, notes, created_at FROM sip_providers ORDER BY id DESC`;
    const [result] = await pool.execute(SQL);
    if (result.length === 0) {
      const error = new Error("Calling Integration not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "data fetched successfully",
      count: result.length,
      result: result,
    };

    await redisClient.setEx(cacheKey, 180, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

router.get(
  "/somecallingapis/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const cacheKey = `crm1:somecalling:${id}`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL =
      "SELECT id, integration_type, provider_name, sip_server, sip_port, sip_username, api_url, api_key, api_secret, callers_id, status, notes, created_at FROM sip_providers WHERE id = ?";
    const [result] = await pool.execute(SQL, [id]);

    if (result.length <= 0) {
      const error = new Error("data loaded failed");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "data fetched successfully",
      result: result[0],
    };

    await redisClient.setEx(cacheKey, 3600, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

// calling gone API

router.post(
  "/call-now",
  authenticate,
  asyncHandler(async (req, res) => {
    console.log("CALL NOW API HIT", new Date().toISOString());
    try {
      const { customerNumber, callerId } = req.body;

      if (!customerNumber || !callerId) {
        return res.status(400).json({
          success: false,
          message: "Customer number and caller ID are required",
        });
      }

      const [providerResult] = await pool.query(`
        SELECT *
        FROM sip_providers
        WHERE status = 'Active'
        ORDER BY id DESC
        LIMIT 1
      `);

      if (!providerResult.length) {
        return res.status(404).json({
          success: false,
          message: "Active SIP provider not found",
        });
      }

      const provider = providerResult[0];
      console.log("SIP PROVIDER");
      console.log("Provider:", provider.provider_name);
      console.log("SIP Username:", provider.sip_username);
      console.log("SIP Server:", provider.sip_server);
      console.log("SIP Port:", provider.sip_port);

      const allowedCallerIds = provider.callers_id
        ? String(provider.callers_id)
            .split(",")
            .map((id) => String(id).trim())
            .filter(Boolean)
        : [];

      const requestedCallerId = String(callerId).trim();

      console.log("Allowed Caller IDs:", allowedCallerIds);
      console.log("Requested Caller ID:", requestedCallerId);

      if (!allowedCallerIds.includes(requestedCallerId)) {
        return res.status(403).json({
          success: false,
          message: "Caller ID not allowed for this SIP provider",
          debug: {
            requestedCallerId,
            allowedCallerIds,
          },
        });
      }

      let number = String(customerNumber).replace(/\D/g, "");

      if (!number.startsWith("91")) {
        number = `91${number}`;
      }

      if (number.length < 12) {
        return res.status(400).json({
          success: false,
          message: "Invalid customer phone number",
          number,
        });
      }

      const actionId = `CRM-${Date.now()}`;

      console.log("");
      console.log("STARTING CRM CALL");
      console.log("Customer Number :", number);
      console.log("Caller ID       :", requestedCallerId);
      console.log("Action ID       :", actionId);
      console.log("Endpoint        :", "illyvoip-endpoint");
      console.log("");

      const channel = "PJSIP/1001";
      console.log("AMI Channel:", channel);

      const originateResponse = await new Promise((resolve, reject) => {
        ami.action(
          {
            Action: "Originate",
            ActionID: actionId,

            // Start the call in your dialplan
            Channel: `Local/${number}@from-crm`,

            // Context: "from-crm",
            // Exten: number,
            // Priority: 1,

            CallerID: `"${requestedCallerId}" <${requestedCallerId}>`,
            Timeout: 60000,

            Async: "true",

            Variable: {
              CRM_ACTION_ID: actionId,
              CRM_CUSTOMER_NUMBER: number,
              CRM_CALLER_ID: requestedCallerId,
            },
          },
          (err, response) => {
            if (err) {
              return reject(err);
            }

            console.log("AMI RESPONSE");
            console.log(response);

            resolve(response);
          },
        );
      });

      const responseStatus =
        originateResponse?.Response || originateResponse?.response || "";

      if (String(responseStatus).toLowerCase() !== "success") {
        console.error("ASTERISK ORIGINATE FAILED");
        console.error(originateResponse);

        return res.status(500).json({
          success: false,
          message: "Asterisk rejected the originate request.",
          data: originateResponse,
        });
      }

      return res.status(200).json({
        success: true,
        message: "Call initiated successfully",
        data: {
          actionId,
          provider: provider.provider_name,
          sipUsername: provider.sip_username,
          sipServer: provider.sip_server,
          sipPort: provider.sip_port,
          customerNumber: number,
          callerId: requestedCallerId,
          channel,
          originateTimeout: 120000,
          asterisk: originateResponse,
        },
      });
    } catch (error) {
      console.error("CRM CALL API ERROR");
      console.error(error);
      return res.status(500).json({
        success: false,
        message: "Internal server error",
        error: error.message,
      });
    }
  }),
);

// customer status

router.get(
  "/allcustomerstatusdata",
  authenticate,
  asyncHandler(async (req, res) => {
    const cacheKey = `crm1:allcustomerstatus:all`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL =
      "SELECT id, status_name, status, notes FROM customer_status ORDER BY id DESC LIMIT 20";
    const [result] = await pool.execute(SQL);

    const response = {
      success: true,
      message: "data fetched successfully",
      count: result.length,
      result,
    };

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

router.post(
  "/customerstatuspost",
  authenticate,
  asyncHandler(async (req, res) => {
    const { status_name, status, notes } = req.body;

    if (!status_name || !status) {
      const error = new Error("All fields are required");
      error.statusCode = 400;
      throw error;
    }

    const [result] = await pool.execute(
      "INSERT INTO customer_status (status_name, status, notes) VALUES (?, ?, ?)",
      [status_name, status, notes ?? null],
    );

    await redisClient.del("crm1:allcustomerstatus:all");

    return res.status(201).json({
      success: true,
      message: "Status created successfully",
      serviceId: result.insertId,
    });
  }),
);

router.put(
  "/customerstatusupdate/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status_name, status, notes } = req.body;

    if (!status_name || !status) {
      const error = new Error("All fields are required");
      error.statusCode = 400;
      throw error;
    }

    const query = `
      UPDATE customer_status
      SET status_name = ?, status = ?, notes = ?
      WHERE id = ?
    `;

    const [result] = await pool.execute(query, [
      status_name,
      status,
      notes ?? null,
      id,
    ]);

    if (result.affectedRows === 0) {
      const error = new Error("Status not found or not updated");
      error.statusCode = 404;
      throw error;
    }

    await redisClient.del(`crm1:somecustomerstatus:${id}`);
    await redisClient.del("crm1:allcustomerstatus:all");

    return res.status(200).json({
      success: true,
      message: "Status updated successfully",
      result,
    });
  }),
);

router.delete(
  "/customerstatusdelete/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;

    const [status] = await pool.execute(
      "SELECT * FROM customer_status WHERE id = ?",
      [id],
    );

    if (status.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Status not found",
      });
    }

    if (status[0].status_name === "Follow-up Pending") {
      return res.status(400).json({
        success: false,
        message:
          "This lead status is used for scheduling follow-ups in caller dashboard. You cannot delete it.",
      });
    }

    const [result] = await pool.execute(
      "DELETE FROM customer_status WHERE id = ?",
      [id],
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({
        success: false,
        message: "Status not deleted",
      });
    }

    await redisClient.del(`crm1:somecustomerstatus:${id}`);
    await redisClient.del("crm1:allcustomerstatus:all");

    return res.status(200).json({
      success: true,
      message: "Status deleted successfully",
    });
  }),
);

router.get(
  "/somecustomerstatus/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const cacheKey = `crm1:somecustomerstatus:${id}`;
    const cache = await redisClient.get(cacheKey);
    if (cache) {
      return res.status(200).json(JSON.parse(cache));
    }

    const SQL =
      "SELECT id, status_name, status, notes FROM customer_status WHERE id = ?";
    const [result] = await pool.execute(SQL, [id]);

    if (result.length === 0) {
      const error = new Error("data not found");
      error.statusCode = 404;
      throw error;
    }

    const response = {
      success: true,
      message: "data fetched successfully",
      result,
    };

    await redisClient.set(cacheKey, JSON.stringify(response));
    return res.status(200).json(response);
  }),
);

export default router;
