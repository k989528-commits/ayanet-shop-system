
/* =========================================================
   AYANET SHOP SUBSCRIPTION SYSTEM
   KSh 500 MONTHLY
   7-DAY FREE TRIAL
   AYANET SHOP: FREE FOREVER
   SAFARICOM M-PESA STK PUSH
   SUPER ADMIN MANUAL APPROVAL PRESERVED
========================================================= */

(function () {
    "use strict";

    const SUPABASE_URL =
        "https://jltadhukraspfdaxbvwo.supabase.co";

    const SUPABASE_KEY =
        "sb_publishable_tItrrAg_q9xSCskecgc5Jg_bJkxsOiu";

    const MONTHLY_PRICE = 500;

    let db;
    let currentUser = null;
    let currentShopId = null;
    let isPlatformAdmin = false;
    let checkNumber = 0;
    let paymentInProgress = false;

    const operationalSections = [
        "serviceManagementSection",
        "ordersSection",
        "productsSection",
        "salesSection",
        "expensesSection",
        "dailySummarySection",
        "monthlySummarySection",
        "salesHistorySection"
    ];

    function el(id) {
        return document.getElementById(id);
    }

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, function (c) {
            return {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            }[c];
        });
    }

    function kenyaDate(value) {
        if (!value) return "Not available";

        return new Date(value).toLocaleString("en-KE", {
            timeZone: "Africa/Nairobi",
            dateStyle: "medium",
            timeStyle: "short"
        });
    }

    function addStyles() {
        if (el("ayanetSubscriptionStyles")) return;

        const style = document.createElement("style");
        style.id = "ayanetSubscriptionStyles";

        style.textContent = `
            #ayanetSubscriptionPanel {
                display:none;
                background:#fff;
                color:#222;
                border:2px solid #e0e0e0;
                border-radius:12px;
                padding:20px;
                margin:18px 0;
                box-shadow:0 3px 12px rgba(0,0,0,.08);
            }

            #ayanetSubscriptionPanel h2 {
                margin-top:0;
                color:#123d69;
            }

            #ayanetSubscriptionPanel input {
                width:100%;
                box-sizing:border-box;
                padding:12px;
                margin:7px 0 14px;
                border:1px solid #bbb;
                border-radius:7px;
                font-size:16px;
            }

            #ayanetSubscriptionPanel button {
                padding:11px 17px;
                border:0;
                border-radius:7px;
                cursor:pointer;
                font-weight:bold;
                margin:5px 5px 5px 0;
            }

            #ayanetSubscriptionPanel button:disabled {
                opacity:.6;
                cursor:not-allowed;
            }

            .ayanet-pay-button,
            .ayanet-approve-button {
                background:#087b42;
                color:white;
            }

            .ayanet-reject-button {
                background:#b42318;
                color:white;
            }

            .ayanet-subscription-card {
                border:1px solid #ddd;
                border-radius:9px;
                padding:13px;
                margin:12px 0;
                background:#fafafa;
            }

            .ayanet-subscription-message {
                padding:12px;
                border-radius:7px;
                margin:12px 0;
                background:#eef5ff;
            }

            .ayanet-subscription-error {
                color:#a40000;
                font-weight:bold;
            }

            .ayanet-subscription-success {
                color:#087b42;
                font-weight:bold;
            }

            .ayanet-locked {
                border-color:#b42318;
                background:#fff4f2;
            }

            #ayanetAdminPayments {
                margin-top:25px;
                padding-top:15px;
                border-top:2px solid #ddd;
            }
        `;

        document.head.appendChild(style);
    }

    function createPanel() {
        if (el("ayanetSubscriptionPanel")) return;

        const dashboard = el("adminDashboard");
        if (!dashboard) return;

        const panel = document.createElement("section");
        panel.id = "ayanetSubscriptionPanel";

        const main = dashboard.querySelector("main");

        if (main) {
            main.parentNode.insertBefore(panel, main);
        } else {
            dashboard.insertBefore(panel, dashboard.firstChild);
        }
    }

    function showOperationalSections(show) {
        operationalSections.forEach(function (id) {
            const section = el(id);
            if (section) {
                section.style.display = show ? "" : "none";
            }
        });

        const salesCart = el("salesCartSection");

        if (salesCart) {
            salesCart.style.display = show ? "" : "none";
        }
    }

    function hidePanel() {
        const panel = el("ayanetSubscriptionPanel");
        if (panel) panel.style.display = "none";
    }

    function message(text, isError) {
        const box = el("ayanetSubscriptionMessage");
        if (!box) return;

        box.className = isError
            ? "ayanet-subscription-message ayanet-subscription-error"
            : "ayanet-subscription-message ayanet-subscription-success";

        box.textContent = text;
    }

    async function checkPlatformAdmin() {
        if (!currentUser) return false;

        const { data, error } = await db
            .from("platform_admins")
            .select("user_id")
            .eq("user_id", currentUser.id)
            .maybeSingle();

        if (error) {
            console.warn("Platform admin check:", error.message);
            return false;
        }

        return !!data;
    }

    async function loadShop(shopId) {
        const { data, error } = await db
            .from("shops")
            .select("*")
            .eq("id", shopId)
            .maybeSingle();

        if (error) throw error;

        if (!data) {
            throw new Error("The selected shop could not be found.");
        }

        return data;
    }

    function getSubscriptionState(shop) {
        if (shop.subscription_exempt === true) {
            return "free";
        }

        if (shop.status !== "active") {
            return "suspended";
        }

        const expiry = shop.subscription_expires_at
            ? new Date(shop.subscription_expires_at).getTime()
            : 0;

        if (expiry > Date.now()) {
            return "active";
        }

        return "expired";
    }

    function showFreeShop(shop) {
        showOperationalSections(true);

        const panel = el("ayanetSubscriptionPanel");

        panel.classList.remove("ayanet-locked");
        panel.style.display = isPlatformAdmin ? "block" : "none";

        panel.innerHTML = `
            <h2>AYANET Subscription</h2>
            <div class="ayanet-subscription-message">
                <strong>${escapeHTML(shop.name)}</strong><br>
                This shop has free lifetime access to AYANET Shop Management.
                No monthly payment is required.
            </div>
        `;
    }

    function showActiveShop(shop) {
        showOperationalSections(true);

        const panel = el("ayanetSubscriptionPanel");

        panel.classList.remove("ayanet-locked");
        panel.style.display = isPlatformAdmin ? "block" : "none";

        panel.innerHTML = `
            <h2>AYANET Subscription</h2>
            <div class="ayanet-subscription-message">
                <strong>Subscription active</strong><br>
                Shop: ${escapeHTML(shop.name)}<br>
                Expires: ${escapeHTML(
                    kenyaDate(shop.subscription_expires_at)
                )}
            </div>
        `;
    }

    async function showLockedShop(shop, state) {
        showOperationalSections(false);

        const panel = el("ayanetSubscriptionPanel");

        panel.style.display = "block";
        panel.classList.add("ayanet-locked");

        const trialStarted = shop.trial_started_at
            ? kenyaDate(shop.trial_started_at)
            : "Not available";

        const expiry = shop.subscription_expires_at
            ? kenyaDate(shop.subscription_expires_at)
            : "No expiry date recorded";

        const statusText = state === "suspended"
            ? "This shop is suspended. Please contact AYANET support."
            : "Your free trial or paid subscription has expired.";

        panel.innerHTML = `
            <h2>AYANET Subscription Required</h2>

            <div class="ayanet-subscription-message">
                <strong>Shop:</strong> ${escapeHTML(shop.name)}<br>
                <strong>Status:</strong> ${escapeHTML(state.toUpperCase())}<br>
                <strong>Trial started:</strong> ${escapeHTML(trialStarted)}<br>
                <strong>Subscription expiry:</strong> ${escapeHTML(expiry)}
            </div>

            <p>${escapeHTML(statusText)}</p>

            ${state === "expired" ? `
                <div class="ayanet-subscription-card">
                    <h3>Monthly Subscription: KSh ${MONTHLY_PRICE}</h3>

                    <p>
                        Enter your registered Kenyan M-Pesa phone number.
                        Safaricom will send a payment request to your phone.
                    </p>

                    <form id="ayanetSubscriptionPaymentForm">

                        <label>M-Pesa phone number</label>

                        <input
                            type="tel"
                            id="ayanetMpesaPhone"
                            placeholder="0712345678 or 254712345678"
                            maxlength="15"
                            autocomplete="tel"
                            required
                        >

                        <p>
                            <strong>Amount: KSh ${MONTHLY_PRICE}</strong>
                        </p>

                        <button
                            class="ayanet-pay-button"
                            type="submit">
                            Pay KSh ${MONTHLY_PRICE} with M-Pesa
                        </button>

                    </form>

                    <div
                        id="ayanetSubscriptionMessage"
                        class="ayanet-subscription-message">
                    </div>
                </div>
            ` : ""}

            <div id="ayanetPaymentHistory"></div>
        `;

        const form = el("ayanetSubscriptionPaymentForm");

        if (form) {
            form.addEventListener("submit", submitPayment);
        }

        await loadPaymentHistory(shop.id);
    }

    async function loadPaymentHistory(shopId) {
        const target = el("ayanetPaymentHistory");

        if (!target) return;

        const { data, error } = await db
            .from("shop_subscription_payments")
            .select("*")
            .eq("shop_id", shopId)
            .order("submitted_at", { ascending: false });

        if (error) {
            target.textContent =
                "Payment history is temporarily unavailable.";

            console.warn("Payment history:", error.message);
            return;
        }

        if (!data || data.length === 0) {
            target.textContent =
                "No subscription payments submitted yet.";
            return;
        }

        target.innerHTML = `
            <h3>Payment History</h3>

            ${data.map(function (payment) {
                return `
                    <div class="ayanet-subscription-card">

                        <strong>Transaction:</strong>
                        ${escapeHTML(payment.transaction_code)}<br>

                        <strong>Amount:</strong>
                        KSh ${escapeHTML(payment.amount)}<br>

                        <strong>Status:</strong>
                        ${escapeHTML(payment.status)}<br>

                        <strong>Submitted:</strong>
                        ${escapeHTML(kenyaDate(payment.submitted_at))}

                        ${payment.admin_note ? `
                            <br>
                            <strong>Admin note:</strong>
                            ${escapeHTML(payment.admin_note)}
                        ` : ""}

                    </div>
                `;
            }).join("")}
        `;

        const pending = data.some(function (payment) {
            return String(payment.status).toLowerCase() === "pending";
        });

        const form = el("ayanetSubscriptionPaymentForm");

        if (pending && form) {
            const button = form.querySelector("button");

            if (button) {
                button.disabled = true;
                button.textContent =
                    "Payment Already Submitted - Awaiting Approval";
            }

            const phoneInput = el("ayanetMpesaPhone");

            if (phoneInput) phoneInput.disabled = true;
        }
    }

    async function submitPayment(event) {
        event.preventDefault();

        if (paymentInProgress) return;

        const phoneInput = el("ayanetMpesaPhone");

        const phone = phoneInput
            ? phoneInput.value.trim()
            : "";

        const button = event.target.querySelector("button");

        if (!currentShopId) {
            message("Please select your shop and try again.", true);
            return;
        }

        if (!phone) {
            message("Please enter your M-Pesa phone number.", true);
            return;
        }

        paymentInProgress = true;
        button.disabled = true;
        button.textContent = "Sending M-Pesa request...";

        try {
            const { data, error } = await db.functions.invoke(
                "mpesa-stk-push",
                {
                    body: {
                        shop_id: currentShopId,
                        phone: phone,
                        amount: MONTHLY_PRICE
                    }
                }
            );

            if (error) {
                throw new Error(
                    error.message || "Could not send M-Pesa request."
                );
            }

            if (!data || data.success !== true) {
                throw new Error(
                    data?.error || "M-Pesa request was not successful."
                );
            }

            message(
                "M-Pesa request sent! Check your phone and enter your M-Pesa PIN to complete payment. Your payment will remain pending until AYANET Super Admin approves it.",
                false
            );

            button.textContent = "M-Pesa Request Sent";

            phoneInput.disabled = true;

        } catch (error) {
            console.error("M-Pesa payment error:", error);

            message(
                error.message || "Payment request failed. Please try again.",
                true
            );

            button.disabled = false;
            button.textContent =
                "Pay KSh 500 with M-Pesa";

            paymentInProgress = false;
        }
    }

    async function loadAdminPayments() {
        if (!isPlatformAdmin) return;

        const panel = el("ayanetSubscriptionPanel");

        if (!panel) return;

        let adminArea = el("ayanetAdminPayments");

        if (!adminArea) {
            adminArea = document.createElement("div");
            adminArea.id = "ayanetAdminPayments";
            panel.appendChild(adminArea);
        }

        adminArea.innerHTML = `
            <h2>Super Admin - Subscription Payments</h2>

            <p>
                Review M-Pesa payments submitted by shops.
            </p>

            <div id="ayanetAdminPaymentList">
                Loading payments...
            </div>
        `;

        const { data: payments, error } = await db
            .from("shop_subscription_payments")
            .select("*")
            .eq("status", "pending")
            .order("submitted_at", { ascending: true });

        const list = el("ayanetAdminPaymentList");

        if (error) {
            list.textContent =
                "Could not load payments: " + error.message;
            return;
        }

        if (!payments || payments.length === 0) {
            list.textContent =
                "There are no pending subscription payments.";
            return;
        }

        const shopIds = [
            ...new Set(payments.map(function (p) {
                return p.shop_id;
            }))
        ];

        const { data: shops, error: shopsError } = await db
            .from("shops")
            .select("id,name")
            .in("id", shopIds);

        if (shopsError) {
            list.textContent =
                "Could not load shop names: " + shopsError.message;
            return;
        }

        const shopNames = {};

        (shops || []).forEach(function (shop) {
            shopNames[shop.id] = shop.name;
        });

        list.innerHTML = payments.map(function (payment) {
            return `
                <div class="ayanet-subscription-card">

                    <strong>Shop:</strong>
                    ${escapeHTML(
                        shopNames[payment.shop_id] || payment.shop_id
                    )}<br>

                    <strong>M-Pesa code:</strong>
                    ${escapeHTML(payment.transaction_code)}<br>

                    <strong>Amount:</strong>
                    KSh ${escapeHTML(payment.amount)}<br>

                    <strong>Submitted:</strong>
                    ${escapeHTML(kenyaDate(payment.submitted_at))}<br>

                    <label>Admin note (optional)</label>

                    <input
                        type="text"
                        id="ayanetNote_${escapeHTML(payment.id)}"
                        placeholder="Approval or rejection note"
                    >

                    <button
                        class="ayanet-approve-button"
                        data-payment-id="${escapeHTML(payment.id)}"
                        data-decision="approved">
                        Approve Payment
                    </button>

                    <button
                        class="ayanet-reject-button"
                        data-payment-id="${escapeHTML(payment.id)}"
                        data-decision="rejected">
                        Reject Payment
                    </button>

                </div>
            `;
        }).join("");

        list.querySelectorAll("button[data-payment-id]")
            .forEach(function (button) {
                button.addEventListener("click", reviewPayment);
            });
    }

    async function reviewPayment(event) {
        const button = event.currentTarget;

        const paymentId = button.dataset.paymentId;
        const decision = button.dataset.decision;

        const noteInput = el("ayanetNote_" + paymentId);

        const note = noteInput
            ? noteInput.value.trim()
            : "";

        const question = decision === "approved"
            ? "Approve this M-Pesa payment and unlock the shop for one month?"
            : "Reject this M-Pesa payment?";

        if (!window.confirm(question)) return;

        button.disabled = true;
        button.textContent = "Processing...";

        const { data, error } = await db.rpc(
            "review_shop_subscription_payment",
            {
                p_payment_id: paymentId,
                p_decision: decision,
                p_admin_note: note || null
            }
        );

        if (error) {
            alert("Payment review failed: " + error.message);

            button.disabled = false;

            button.textContent = decision === "approved"
                ? "Approve Payment"
                : "Reject Payment";

            return;
        }

        if (data !== true) {
            alert("The payment review was not confirmed.");
            button.disabled = false;
            return;
        }

        alert(
            decision === "approved"
                ? "Payment approved. The shop subscription has been renewed."
                : "Payment rejected."
        );

        await loadAdminPayments();

        if (currentShopId) {
            await refreshCurrentShop();
        }
    }

    async function refreshCurrentShop() {
        const thisCheck = ++checkNumber;

        if (!currentShopId || !currentUser) return;

        createPanel();

        const panel = el("ayanetSubscriptionPanel");

        if (panel) {
            panel.style.display = "block";
            panel.classList.remove("ayanet-locked");
            panel.innerHTML =
                "<p>Checking shop subscription...</p>";
        }

        showOperationalSections(false);

        try {
            const shop = await loadShop(currentShopId);

            if (thisCheck !== checkNumber) return;

            const state = getSubscriptionState(shop);

            if (state === "free") {
                showFreeShop(shop);
            } else if (state === "active") {
                showActiveShop(shop);
            } else {
                await showLockedShop(shop, state);
            }

            if (thisCheck !== checkNumber) return;

            if (isPlatformAdmin) {
                if (panel) panel.style.display = "block";
                await loadAdminPayments();
            }

        } catch (error) {
            console.error("Subscription check failed:", error);

            showOperationalSections(false);

            if (panel) {
                panel.style.display = "block";

                panel.innerHTML = `
                    <h2>Subscription Check</h2>

                    <p class="ayanet-subscription-error">
                        Could not verify this shop's subscription.
                    </p>

                    <p>${escapeHTML(error.message)}</p>

                    <button id="ayanetRetrySubscription">
                        Try Again
                    </button>
                `;

                el("ayanetRetrySubscription")
                    .addEventListener("click", refreshCurrentShop);
            }
        }
    }

    async function start() {
        if (!window.supabase ||
            !window.supabase.createClient) {
            console.error("Supabase library was not found.");
            return;
        }

        addStyles();
        createPanel();

        db = window.supabase.createClient(
            SUPABASE_URL,
            SUPABASE_KEY
        );

        const { data, error } = await db.auth.getSession();

        if (error || !data.session) return;

        currentUser = data.session.user;

        isPlatformAdmin = await checkPlatformAdmin();

        window.ayanetRefreshSubscription = refreshCurrentShop;

        window.addEventListener(
            "ayanet-shop-changed",
            function (event) {
                const detail = event.detail || {};

                currentShopId =
                    detail.shopId ||
                    window.AYANET_CURRENT_SHOP_ID ||
                    null;

                paymentInProgress = false;
                refreshCurrentShop();
            }
        );

        if (window.AYANET_CURRENT_SHOP_ID) {
            currentShopId = window.AYANET_CURRENT_SHOP_ID;
            await refreshCurrentShop();
        }

        db.auth.onAuthStateChange(function (event, session) {
            if (event === "SIGNED_OUT" || !session) {
                currentUser = null;
                currentShopId = null;
                paymentInProgress = false;

                checkNumber++;

                showOperationalSections(true);
                hidePanel();
            }
        });
    }

    document.addEventListener("DOMContentLoaded", start);

})();
