import { db, auth } from "../firebase.js";
import {
    collection,
    addDoc,
    serverTimestamp,
    getDocs,
    query,
    where,
    orderBy
} from "firebase/firestore";

// ----------------- ПРОВЕРКА ДАЛИ АВТОМОБИЛОТ Е СЛОБОДЕН ВО ДАДЕНИОТ ПЕРИОД -----------------
export async function isCarAvailable(carId, dateFrom, dateTo) {
    if (!carId || !dateFrom || !dateTo) return false;

    const bookingsRef = collection(db, "bookings");
    const q = query(
        bookingsRef,
        where("carId", "==", carId),
        where("status", "in", ["confirmed", "active"]) // само активни/потврдени резервации
    );

    const snapshot = await getDocs(q);
    const requestedStart = new Date(dateFrom);
    const requestedEnd = new Date(dateTo);

    for (const doc of snapshot.docs) {
        const booking = doc.data();
        const existingStart = new Date(booking.dateFrom);
        const existingEnd = new Date(booking.dateTo);

        // Проверка дали периодите се преклопуваат
        if (requestedStart <= existingEnd && requestedEnd >= existingStart) {
            return false; // зафатено
        }
    }
    return true; // слободно
}

// ----------------- ПРЕСМЕТКА НА БРОЈ НА ДЕНОВИ -----------------
function getDaysBetween(dateFrom, dateTo) {
    if (!dateFrom || !dateTo) return 1;
    const start = new Date(dateFrom);
    const end = new Date(dateTo);
    const diff = end - start;
    return Math.max(1, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

// ----------------- ПРЕСМЕТКА НА ВКУПНА ЦЕНА -----------------
export function calculateTotalStandalone() {
    const car = window.currentBookingCar;
    if (!car) return 0;

    const pricePerDay = car.lead_price?.price_per_day || 50;
    const dateFrom = document.getElementById("dateFrom")?.value;
    const dateTo = document.getElementById("dateTo")?.value;
    const days = getDaysBetween(dateFrom, dateTo);
    const baseTotal = pricePerDay * days;

    const addDrivers = parseInt(document.getElementById("additional-drivers")?.value) || 0;
    const child = parseInt(document.getElementById("child-seat")?.value) || 0;
    const booster = parseInt(document.getElementById("booster-seat")?.value) || 0;
    const snow = document.getElementById("snow-chains")?.checked ? 1 : 0;

    const extrasTotal = (addDrivers * 16) + (child * 20) + (booster * 20) + (snow * 20);
    const total = baseTotal + extrasTotal;

    const totalEl = document.getElementById("modal-total");
    if (totalEl) totalEl.innerHTML = `Total: €${total.toFixed(2)}`;
    return total;
}

// ----------------- ОТВОРИ МОДАЛ -----------------
export function openModalStandalone(car) {
    window.currentBookingCar = car;

    const carNameEl = document.getElementById("modal-car-name");
    const carImageEl = document.getElementById("modal-car-image");
    const carInfoEl = document.getElementById("modal-car-info");
    if (carNameEl) carNameEl.innerText = `${car.make || ''} ${car.model || ''}`;
    if (carImageEl) carImageEl.src = car.images?.[0]?.url || "images/default-car.png";
    if (carInfoEl) carInfoEl.innerText = renderCarInfo(car);

    // Ресетирај ги extras
    ["additional-drivers", "child-seat", "booster-seat"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = 0;
    });
    const snowEl = document.getElementById("snow-chains");
    if (snowEl) snowEl.checked = false;

    calculateTotalStandalone();
    const modal = document.getElementById("booking-modal");
    if (modal) modal.style.display = "flex";

    // Event listeners за автоматско ажурирање на цената
    ["additional-drivers", "child-seat", "booster-seat", "snow-chains"].forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.removeEventListener('input', calculateTotalStandalone);
            el.removeEventListener('change', calculateTotalStandalone);
            el.addEventListener('input', calculateTotalStandalone);
            el.addEventListener('change', calculateTotalStandalone);
        }
    });

    document.getElementById('dateFrom')?.addEventListener('change', calculateTotalStandalone);
    document.getElementById('dateTo')?.addEventListener('change', calculateTotalStandalone);
}

// ----------------- ЗАТВОРИ МОДАЛ -----------------
export function closeModal() {
    const modal = document.getElementById("booking-modal");
    if (modal) modal.style.display = "none";
    window.currentBookingCar = null;
}

// ----------------- ПОМОШНА ФУНКЦИЈА ЗА РЕНДЕРИРАЊЕ НА CAR INFO -----------------
function renderCarInfo(car) {
    if (Array.isArray(car.features) && car.features.length) {
        return car.features.map(f => f.toUpperCase()).join(" · ");
    }
    return [car.transmission, car.fuel, car.seats ? car.seats + " seats" : null]
        .filter(Boolean)
        .join(" · ");
}

// ----------------- ПОТВРДИ БУКИНГ (СЕГА СО ПРОВЕРКА НА ДОСТАПНОСТ И ВИСТИНСКИ КОРИСНИК) -----------------
export async function confirmBooking() {
    if (!db) {
        alert("❌ Firebase не е иницијализиран!");
        return { success: false, error: "db missing" };
    }
    if (!window.currentBookingCar) {
        alert("❌ Нема избрано автомобил!");
        return { success: false, error: "no car" };
    }

    // Провери дали корисникот е најавен
    const user = auth.currentUser;
    if (!user) {
        alert("❌ Мора да сте најавени за да резервирате!");
        document.getElementById('loginModal').style.display = 'flex';
        return { success: false, error: "not authenticated" };
    }

    const btn = document.querySelector('#booking-modal button');
    const originalText = btn?.textContent || 'Confirm Booking';
    if (btn) { btn.disabled = true; btn.textContent = 'Processing...'; }

    let bookingData;

    try {
        const car = window.currentBookingCar;
        const carId = car.id || car.vehicle_id || 'unknown';
        const dateFrom = document.getElementById("dateFrom")?.value;
        const dateTo = document.getElementById("dateTo")?.value;
        const location = document.getElementById("location")?.value || "Skopje International Airport";

        if (!dateFrom || !dateTo) {
            alert("❌ Избери датуми!");
            return { success: false, error: "missing dates" };
        }

        // 🔍 ПРОВЕРКА НА ДОСТАПНОСТ
        const available = await isCarAvailable(carId, dateFrom, dateTo);
        if (!available) {
            alert("❌ Овој автомобил е веќе резервиран во избраниот период. Изберете друг датум или автомобил.");
            return { success: false, error: "car not available" };
        }

        const days = getDaysBetween(dateFrom, dateTo);
        const pricePerDay = car.lead_price?.price_per_day || 50;
        const basePrice = pricePerDay * days;

        // 👤 КОРИСТИ ГО ВИСТИНСКИОТ НАЈАВЕН КОРИСНИК
        const userId = user.uid;
        const userEmail = user.email;
        const userName = user.displayName || user.email?.split('@')[0] || "Anonymous";

        const extras = {
            additionalDrivers: parseInt(document.getElementById("additional-drivers")?.value) || 0,
            childSeats: parseInt(document.getElementById("child-seat")?.value) || 0,
            boosterSeats: parseInt(document.getElementById("booster-seat")?.value) || 0,
            snowChains: document.getElementById("snow-chains")?.checked || false
        };

        const extrasTotal = (extras.additionalDrivers * 16) +
            (extras.childSeats * 20) +
            (extras.boosterSeats * 20) +
            (extras.snowChains ? 20 : 0);

        const total = basePrice + extrasTotal;

        bookingData = {
            bookingId: 'BOOK-' + Date.now(),
            carId,
            carMake: car.make || '',
            carModel: car.model || '',
            carImage: car.images?.[0]?.url || '',
            dateFrom,
            dateTo,
            days,
            pricePerDay,
            basePrice,
            pickupLocation: location,
            userId,
            userEmail,
            userName,      // 👈 ИМЕ И ПРЕЗИМЕ (од displayName или емаил)
            extras,
            extrasTotal,
            total,
            status: 'confirmed',
            createdAt: serverTimestamp(),
            timestamp: new Date().toISOString()
        };

        console.log("📦 Испраќам до Firebase:", bookingData);
        const bookingsRef = collection(db, "bookings");
        const docRef = await addDoc(bookingsRef, bookingData);

        console.log("✅ Booking зачуван со ID:", docRef.id);
        alert(`✅ Резервацијата е потврдена!\n\nID: ${docRef.id}\nВкупно: €${total.toFixed(2)}\n\nЗачувано во Firebase.`);

        // Backup во localStorage
        const localBookings = JSON.parse(localStorage.getItem('localBookings') || '[]');
        localBookings.push({ ...bookingData, firebaseId: docRef.id });
        localStorage.setItem('localBookings', JSON.stringify(localBookings));

        closeModal();
        return { success: true, bookingId: docRef.id };

    } catch (error) {
        console.error("❌ Firebase грешка:", error);
        alert(`⚠️ Грешка при зачувување во Firebase:\n${error.message}\n\nРезервацијата е зачувана локално.`);

        const localData = { ...bookingData, error: error.message, localId: Date.now() };
        const localBookings = JSON.parse(localStorage.getItem('localBookings') || '[]');
        localBookings.push(localData);
        localStorage.setItem('localBookings', JSON.stringify(localBookings));

        closeModal();
        return { success: false, error: error.message };
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = originalText; }
    }
}

// ----------------- ПРЕЗЕМИ РЕЗЕРВАЦИИ ЗА НАЈАВЕНИОТ КОРИСНИК -----------------
export async function getUserBookings() {
    const user = auth.currentUser;
    if (!user) return [];

    try {
        const q = query(
            collection(db, "bookings"),
            where("userId", "==", user.uid),
            orderBy("createdAt", "desc")
        );
        const snapshot = await getDocs(q);
        return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
        console.error("Грешка при вчитување на резервации:", error);
        return JSON.parse(localStorage.getItem(`bookings_${user.email}`) || '[]');
    }
}

// ----------------- ТЕСТ КОНЕКЦИЈА -----------------
export async function testFirebaseConnection() {
    try {
        const testRef = collection(db, "test");
        await getDocs(testRef);
        console.log("✅ Firebase конекцијата е OK");
        return { success: true };
    } catch (error) {
        console.error("❌ Firebase конекцијата не работи:", error);
        return { success: false, error: error.message };
    }
}

// ----------------- АЖУРИРАЈ ДАТУМИ ВО МОДАЛ -----------------
export function updateModalDates() {
    const dateFrom = document.getElementById('dateFrom')?.value;
    const dateTo = document.getElementById('dateTo')?.value;
    const pickup = document.getElementById('location')?.value || 'Skopje International Airport';
    const elFrom = document.getElementById('modal-date-from');
    const elTo = document.getElementById('modal-date-to');
    const elPickup = document.getElementById('modal-pickup');
    if (elFrom) elFrom.textContent = dateFrom || 'Not selected';
    if (elTo) elTo.textContent = dateTo || 'Not selected';
    if (elPickup) elPickup.textContent = pickup;

    if (window.currentBookingCar) {
        calculateTotalStandalone();
    }
}

// ----------------- ГЛОБАЛНО ИЗЛОЖУВАЊЕ -----------------
window.openModalStandalone = openModalStandalone;
window.confirmBooking = confirmBooking;
window.closeModal = closeModal;
window.calculateTotalStandalone = calculateTotalStandalone;
window.updateModalDates = updateModalDates;
window.getUserBookings = getUserBookings;
window.testFirebaseConnection = testFirebaseConnection;
window.saveBookingToFirebase = confirmBooking;

console.log("🔥 Confirmation.js loaded – со проверка на достапност и Firebase Auth");