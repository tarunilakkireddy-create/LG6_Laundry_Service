require("dotenv").config();

const mongoose = require("mongoose");
const { connectMongo } = require("./config/mongo");
const User = require("./models/mongo/User");

async function createDelivery() {
    try {
        const email = process.env.DELIVERY_EMAIL;
        const password = process.env.DELIVERY_PASSWORD;

        if (!email || !password) {
            throw new Error("Set DELIVERY_EMAIL and DELIVERY_PASSWORD in .env");
        }

        await connectMongo();

        let user = await User.findOne({ email });

        if (user) {
            user.role = "delivery";
            user.isActive = true;
            user.password = password;
            await user.save();
            console.log("Existing delivery account updated.");
        } else {
            user = await User.create({
                name: "LG-6 Delivery Staff",
                email,
                password,
                role: "delivery",
                isActive: true
            });
            console.log("Delivery account created.");
        }

        console.log({
            name: user.name,
            email: user.email,
            role: user.role,
            isActive: user.isActive
        });
    } catch (error) {
        console.error("ERROR:", error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

createDelivery();
