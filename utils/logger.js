const fs = require('fs/promises');
const path = require('path');

const logsDirectory = path.join(__dirname, '..', 'logs');

async function writeLog(fileName, message) {
    try {
        await fs.mkdir(logsDirectory, { recursive: true });
        await fs.appendFile(
            path.join(logsDirectory, fileName),
            `${new Date().toISOString()} ${message}\n`,
            'utf8'
        );
    } catch (error) {
        console.error('Unable to write application log:', error.message);
    }
}

module.exports = { writeLog };
