const mongoose = require('mongoose');
const bcrypt = require('bcrypt');

const userSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true, minlength: 1 },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    },
    password: { type: String, required: true, minlength: 8, select: false },
    role: {
        type: String,
        enum: ['admin', 'delivery_staff', 'customer'],
        default: 'customer',
        required: true
    },
    tokenVersion: { type: Number, default: 0, min: 0 }
}, { timestamps: true });

userSchema.pre('save', async function hashPassword() {
    if (this.isModified('password')) {
        this.password = await bcrypt.hash(this.password, 12);
    }
});

userSchema.methods.comparePassword = function comparePassword(password) {
    return bcrypt.compare(password, this.password);
};

module.exports = mongoose.models.User ||
    mongoose.model('User', userSchema);
