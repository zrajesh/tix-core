
const { OAuth2Client } = require("google-auth-library");
const { config } = require("../config");

const oauth2Client = new OAuth2Client(
    config.GOOGLE_CLIENT_ID,
    config.GOOGLE_CLIENT_SECRET
);

oauth2Client.setCredentials({
    refresh_token: config.GMAIL_REFRESH_TOKEN
});

const SENDER_NAME = "RailGoo";

const encodeMimeMessage = (message) =>
    Buffer.from(message, "utf8").toString("base64url");

const sendEmail = async ({ to, subject, text, html }) => {
    try {
        const { token } = await oauth2Client.getAccessToken();

        if (!token) {
            throw new Error("Unable to obtain Gmail API access token");
        }

        const from = config.GMAIL_USER || config.MAIL_SEND;

        const mimeMessage = [
            `From: ${SENDER_NAME} <${from}>`,
            `To: ${to}`,
            `Subject: ${subject}`,
            "MIME-Version: 1.0",
            'Content-Type: multipart/alternative; boundary="railgoo_boundary"',
            "",
            "--railgoo_boundary",
            'Content-Type: text/plain; charset="UTF-8"',
            "Content-Transfer-Encoding: 8bit",
            "",
            text,
            "",
            "--railgoo_boundary",
            'Content-Type: text/html; charset="UTF-8"',
            "Content-Transfer-Encoding: 8bit",
            "",
            html,
            "",
            "--railgoo_boundary--"
        ].join("\r\n");

        const response = await fetch(
            "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
            {
                method: "POST",
                headers: {
                    Authorization: `Bearer ${token}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    raw: encodeMimeMessage(mimeMessage)
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            throw new Error(
                `Gmail API Error (${response.status}): ${JSON.stringify(result)}`
            );
        }

        return result;
    } catch (error) {
        console.error("RailGoo Email Error:", error.message);
        throw error;
    }
};

const sendOtpEmail = async (email, otp, ttlMinutes = 5) => {
    return sendEmail({
        to: email,
        subject: "RailGoo - Email Verification Code",
        text: `Your RailGoo email verification code is ${otp}. It is valid for ${ttlMinutes} minutes. Do not share this code with anyone.`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto; padding: 24px; border: 1px solid #e5e5e5; border-radius: 10px;">
                <h2 style="color: #4A3AFF;">RailGoo Email Verification</h2>
                <p>Your verification code is:</p>
                <h1 style="color: #4A3AFF; letter-spacing: 8px;">${otp}</h1>
                <p>This code expires in <strong>${ttlMinutes} minutes</strong>.</p>
                <p>Do not share this code with anyone.</p>
                <p>If you did not request this code, you can safely ignore this email.</p>
                <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
                <p style="color: #888; font-size: 13px;">RailGoo Account Services</p>
            </div>
        `
    });
};

const sendPasswordResetOtpEmail = async (email, otp, ttlMinutes = 5) => {
    return sendEmail({
        to: email,
        subject: "RailGoo - Password Reset Code",
        text: `Your RailGoo password reset code is ${otp}. It is valid for ${ttlMinutes} minutes. If you did not request this, ignore this email. Never share this code with anyone.`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto; padding: 24px; border: 1px solid #e5e5e5; border-radius: 10px;">
                <h2 style="color: #4A3AFF;">RailGoo Password Reset</h2>
                <p>Use the following code to reset your password:</p>
                <h1 style="color: #4A3AFF; letter-spacing: 8px;">${otp}</h1>
                <p>This code expires in <strong>${ttlMinutes} minutes</strong>.</p>
                <p>Never share this code with anyone.</p>
                <p>If you did not request a password reset, you can safely ignore this email.</p>
                <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
                <p style="color: #888; font-size: 13px;">RailGoo Account Services</p>
            </div>
        `
    });
};

const sendWelcomeEmail = async (email, firstName) => {
    return sendEmail({
        to: email,
        subject: "RailGoo - Account Successfully Created",
        text: `Hello ${firstName}! Your RailGoo account has been successfully created and your email address has been verified.`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 480px; margin: auto; padding: 24px; border: 1px solid #e5e5e5; border-radius: 10px;">
                <h2 style="color: #4A3AFF;">Welcome to RailGoo!</h2>
                <p>Hello <strong>${firstName}</strong>,</p>
                <p>Your account has been successfully created and your email address has been verified.</p>
                <p>You can now sign in to your RailGoo account.</p>
                <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
                <p style="color: #888; font-size: 13px;">RailGoo Account Services</p>
            </div>
        `
    });
};

module.exports = {
    sendOtpEmail,
    sendPasswordResetOtpEmail,
    sendWelcomeEmail
};
