require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const axios = require("axios");
const PDFDocument = require("pdfkit");
const FormData = require("form-data");

const app = express();

/* ================= MIDDLEWARE ================= */
app.use(cors());
app.use(express.json({ limit: "15mb" })); 

/* ================= DATABASE CONNECTION ================= */
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => console.log("✅ Arju Corp Engine Connected (B2B Enabled)"))
  .catch((err) => console.error("❌ Mongo Connection Error:", err));

/* ================= SCHEMAS & MODELS ================= */

// 1. Employee Schema
const Employee = mongoose.model(
  "Employee",
  new mongoose.Schema(
    {
      name: { type: String, required: true },
      companyName: String,
      designation: String,
      salary: { type: Number, default: 0 },
      email: String,
      phone: String,
      address: String,
      joiningDate: String,
      status: { type: String, default: "Active" },
      department: String,
      totalSales: { type: Number, default: 0 } 
    },
    { timestamps: true }
  )
);

// 2. Product Schema
const Product = mongoose.model(
  "Product",
  new mongoose.Schema(
    {
      name: String,
      category: String,
      productCode: String,
      productSize: String,
      description: String,
      image: String,
      stock: { type: Number, default: 0 },
      purchasePrice: { type: Number, default: 0 },
      sellingPrice: { type: Number, default: 0 }
    },
    { timestamps: true }
  )
);

// 3. Sale Schema
const Sale = mongoose.model(
  "Sale",
  new mongoose.Schema(
    {
      employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
      productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
      quantity: Number,
      totalAmount: Number,
      month: Number, 
      year: Number
    },
    { timestamps: true }
  )
);

// 4. Order Schema
const Order = mongoose.model(
  "Order", 
  new mongoose.Schema({
    clientName: { type: String, required: true },
    designation: String,
    groupName: String,
    companyName: { type: String, required: true },
    clientPhone: String,
    clientAddress: String,
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' },
    quantity: { type: Number, default: 1 },
    totalPrice: Number,
    status: { type: String, default: "Pending" }, 
}, { timestamps: true }));

// 5. Expense Schema
const Expense = mongoose.model(
  "Expense", 
  new mongoose.Schema({
    title: String,
    category: { type: String, enum: ['Salary', 'Rent', 'Utility', 'Marketing', 'Other'] },
    amount: Number,
    date: { type: Date, default: Date.now },
    description: String
}, { timestamps: true }));

/* ================= IMGBB UPLOAD UTILITY ================= */
const uploadImage = async (base64) => {
  try {
    const imageBase64 = base64.replace(/^data:image\/\w+;base64,/, "");
    const form = new FormData();
    form.append("image", imageBase64);

    const response = await axios.post(
      `https://api.imgbb.com/1/upload?key=${process.env.IMGBB_API_KEY}`,
      form,
      {
        headers: form.getHeaders(),
        maxBodyLength: Infinity,
        maxContentLength: Infinity
      }
    );
    return response.data.data.url;
  } catch (error) {
    throw new Error("Image upload failed");
  }
};

/* ================= ROUTES ================= */

// --- Employee Routes ---
app.post("/employee", async (req, res) => {
  try {
    const employee = await Employee.create(req.body);
    res.status(201).json(employee);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/employee", async (req, res) => {
  const employees = await Employee.find().sort({ totalSales: -1 });
  res.json(employees);
});

app.delete("/employee/:id", async (req, res) => {
  try {
    await Employee.findByIdAndDelete(req.params.id);
    res.json({ message: "Personnel purged successfully" });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Clear All Employees
app.delete("/clear-all-employees", async (req, res) => {
    try {
        await Employee.deleteMany({});
        res.json({ message: "All employee data wiped" });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// --- Product Routes ---
app.get("/product", async (req, res) => {
  const products = await Product.find().sort({ createdAt: -1 });
  res.json(products);
});

app.post("/product", async (req, res) => {
  try {
    const { image, ...rest } = req.body;
    let imageUrl = image;
    if (image && image.startsWith("data:image")) {
      imageUrl = await uploadImage(image);
    }
    const product = await Product.create({ ...rest, image: imageUrl });
    res.json(product);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete("/product/:id", async (req, res) => {
  try {
    await Product.findByIdAndDelete(req.params.id);
    res.json({ message: "Item removed from inventory" });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Clear All Products
app.delete("/clear-all-products", async (req, res) => {
    try {
        await Product.deleteMany({});
        res.json({ message: "Inventory completely cleared" });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// --- Orders Routes ---
app.get("/orders", async (req, res) => {
  const orders = await Order.find().populate('productId').sort({ createdAt: -1 });
  res.json(orders);
});

app.post("/orders", async (req, res) => {
  try {
    const { productId, quantity, employeeId, totalPrice } = req.body;
    const product = await Product.findById(productId);
    if (!product || product.stock < quantity) return res.status(400).json({ error: "Stock Insufficient" });

    const order = await Order.create(req.body);
    await Product.findByIdAndUpdate(productId, { $inc: { stock: -quantity } });

    if (employeeId) {
      await Employee.findByIdAndUpdate(employeeId, { $inc: { totalSales: totalPrice } });
      const now = new Date();
      await Sale.create({ employeeId, productId, quantity, totalAmount: totalPrice, month: now.getMonth() + 1, year: now.getFullYear() });
    }
    res.status(201).json(order);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete("/orders/:id", async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: "Order not found" });
    // Restore Stock
    await Product.findByIdAndUpdate(order.productId, { $inc: { stock: order.quantity } });
    // Deduct Sale from Employee
    if (order.employeeId) {
      await Employee.findByIdAndUpdate(order.employeeId, { $inc: { totalSales: -order.totalPrice } });
    }
    await Order.findByIdAndDelete(req.params.id);
    res.json({ message: "Order deleted and inventory restored" });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Clear All Orders
app.delete("/clear-all-orders", async (req, res) => {
    try {
        await Order.deleteMany({});
        res.json({ message: "Order history wiped" });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// --- Expenses Routes ---
app.get("/expenses", async (req, res) => {
  const expenses = await Expense.find().sort({ date: -1 });
  res.json(expenses);
});

app.post("/expenses", async (req, res) => {
  try {
    const expense = await Expense.create(req.body);
    res.json(expense);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.delete("/expenses/:id", async (req, res) => {
  try {
    await Expense.findByIdAndDelete(req.params.id);
    res.json({ message: "Expense record removed" });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// Clear All Expenses
app.delete("/clear-all-expenses", async (req, res) => {
    try {
        await Expense.deleteMany({});
        res.json({ message: "Ledger cleared" });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// --- Sales & Analytics Reset ---
app.delete("/sales/clear-all", async (req, res) => {
  try {
    await Sale.deleteMany({}); 
    await Employee.updateMany({}, { totalSales: 0 }); 
    res.json({ message: "Performance metrics reset" });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// --- Standard Dashboard Routes ---
app.get("/dashboard", async (req, res) => {
  try {
    const { month, year } = req.query;
    const queryMonth = parseInt(month) || new Date().getMonth() + 1;
    const queryYear = parseInt(year) || new Date().getFullYear();

    const monthlySalesAgg = await Sale.aggregate([
      { $match: { month: queryMonth, year: queryYear } },
      { $group: { _id: null, total: { $sum: "$totalAmount" } } }
    ]);

    const topPerformers = await Sale.aggregate([
      { $match: { month: queryMonth, year: queryYear } },
      { $group: { _id: "$employeeId", monthlySales: { $sum: "$totalAmount" } } },
      { $lookup: { from: "employees", localField: "_id", foreignField: "_id", as: "details" } },
      { $unwind: "$details" },
      { $sort: { monthlySales: -1 } },
      { $project: { name: "$details.name", companyName: "$details.companyName", totalSales: "$monthlySales" }}
    ]);

    res.json({
      totalSales: monthlySalesAgg[0]?.total || 0,
      topEmployees: topPerformers,
      stock: await Product.find().select("name stock")
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get("/analytics/profit-loss", async (req, res) => {
  try {
    const { month, year } = req.query;
    const queryMonth = parseInt(month) || new Date().getMonth() + 1;
    const queryYear = parseInt(year) || new Date().getFullYear();

    const salesStats = await Sale.aggregate([
      { $match: { month: queryMonth, year: queryYear } },
      { $lookup: { from: "products", localField: "productId", foreignField: "_id", as: "productDetails" } },
      { $unwind: "$productDetails" },
      { $group: { _id: null, totalRevenue: { $sum: "$totalAmount" }, totalCost: { $sum: { $multiply: ["$productDetails.purchasePrice", "$quantity"] } } } }
    ]);

    const employees = await Employee.find();
    const totalSalaries = employees.reduce((acc, emp) => acc + (emp.salary || 0), 0);
    const revenue = salesStats[0]?.totalRevenue || 0;
    const costOfGoods = salesStats[0]?.totalCost || 0;
    const grossProfit = revenue - costOfGoods;
    const netProfit = grossProfit - totalSalaries;

    res.json({
      revenue,
      costOfGoods,
      totalSalaries,
      grossProfit,
      netProfit,
      profitMargin: revenue > 0 ? ((netProfit / revenue) * 100).toFixed(1) : 0,
      stockStatus: await Product.find().select("name stock purchasePrice sellingPrice")
    });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

/* ================= SERVER INIT ================= */
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Arju Corp Engine running on Port ${PORT}`));