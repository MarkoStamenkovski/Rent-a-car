import { db } from "../firebase.js";
import { collection, addDoc, serverTimestamp } from "firebase/firestore";


document.getElementById("contactForm").addEventListener("submit", async function(e) {
    e.preventDefault();

    const name = document.getElementById("name").value.trim();
    const phone = document.getElementById("phone").value.trim();
    const email = document.getElementById("email").value.trim();
    const subject = document.getElementById("subject").value.trim();
    const message = document.getElementById("message").value.trim();
    const status = document.getElementById("formStatus");

    if (!name || !email || !message) {
        status.style.color = "red";
        status.textContent = "Please fill required fields.";
        return;
    }

    try {
        await addDoc(collection(db, "messages"), {
            name,
            phone,
            email,
            subject,
            message,
            createdAt: serverTimestamp()
        });

        status.style.color = "green";
        status.textContent = "Message sent successfully!";
        this.reset();

    } catch (err) {
        status.style.color = "red";
        status.textContent = "Error sending message.";
        console.error(err);
    }
});