/* =====================================================
   AYANET MULTI-SHOP SALES CART + CASH + CUSTOMER M-PESA
   COMPLETE CORRECTED VERSION
   Shared authenticated Supabase client
   Explicit login token for Edge Functions
   Product search | Stock checks | Multi-product cart
   Cash sales | Confirmed M-Pesa sales | PDF receipts
   Kenya date and time
===================================================== */

document.addEventListener("DOMContentLoaded", function () {

    // USE THE SAME SUPABASE CLIENT AS THE DASHBOARD
    const db = window.AYANET_SUPABASE ||
        window.supabase.createClient(
            "https://jltadhukraspfdaxbvwo.supabase.co",
            "sb_publishable_tItrrAg_q9xSCskecgc5Jg_bJkxsOiu"
        );

    const get = id => document.getElementById(id);

    let products = [];
    let cart = [];
    let lastReceipt = null;
    let savingSale = false;
    let loadingShopId = null;
    let productSearchInput = null;
    let productSearchResults = null;
    let pendingCheckoutId = null;
    let pendingReceiptNumber = null;
    let paymentMethodSelect = null;

    function currentShopId() {
        return window.AYANET_CURRENT_SHOP_ID || null;
    }

    function currentShopName() {
        return window.AYANET_CURRENT_SHOP_NAME || "Your Shop";
    }

    function money(value) {
        return Number(value || 0).toFixed(2);
    }

    function kenyaDateTime() {
        return new Intl.DateTimeFormat("en-KE", {
            timeZone: "Africa/Nairobi",
            dateStyle: "medium",
            timeStyle: "short"
        }).format(new Date());
    }

    function makeReceiptNumber() {
        const date = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Africa/Nairobi",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).format(new Date()).replace(/-/g, "");

        const random = Math.random()
            .toString(36)
            .substring(2, 8)
            .toUpperCase();

        return "AY-" + date + "-" + random;
    }

    function showMessage(message) {
        const element = get("cartSaleMessage");
        if (element) element.textContent = message;
    }

    function calculateTotal() {
        return cart.reduce(
            (sum, item) => sum + item.price * item.quantity,
            0
        );
    }

    // GET THE CURRENT SIGNED-IN USER'S TOKEN
    async function getAuthHeaders() {
        const { data, error } = await db.auth.getSession();

        if (error) {
            throw new Error(
                "Could not read your login session: " + error.message
            );
        }

        const accessToken = data?.session?.access_token;

        if (!accessToken) {
            throw new Error(
                "Your AYANET login session is missing. Please sign out and sign in again."
            );
        }

        return {
            Authorization: "Bearer " + accessToken
        };
    }

    function errorText(error) {
        if (!error) return "Unknown error.";

        const parts = [];

        if (error.message) parts.push(error.message);
        if (error.details) parts.push(error.details);
        if (error.hint) parts.push(error.hint);
        if (error.code) parts.push("Code: " + error.code);

        if (error.context?.status) {
            parts.push("HTTP status: " + error.context.status);
        }

        return parts.length
            ? [...new Set(parts)].join(" | ")
            : String(error);
    }

    async function readFunctionError(error) {
        let message = errorText(error);

        try {
            const context = error?.context;

            if (context && typeof context.clone === "function") {
                const response = context.clone();
                const body = await response.json();

                if (body?.error) message = body.error;
                else if (body?.message) message = body.message;
                else if (body?.warning) message = body.warning;
                else if (body?.details) message = body.details;
            }
        } catch (ignored) {
            console.warn("Could not read payment error response.");
        }

        return message;
    }

    function ensurePaymentMethodSelector() {
        if (get("cartPaymentMethod")) {
            paymentMethodSelect = get("cartPaymentMethod");
            return paymentMethodSelect;
        }

        const customer = get("cartCustomerName");
        const anchor = customer?.parentNode ||
            get("completeCartSaleButton")?.parentNode;
        if (!anchor) return null;

        const wrapper = document.createElement("div");
        wrapper.id = "cartPaymentMethodWrapper";
        wrapper.style.margin = "10px 0";

        const label = document.createElement("label");
        label.htmlFor = "cartPaymentMethod";
        label.textContent = "Payment method";
        label.style.display = "block";
        label.style.fontWeight = "600";
        label.style.marginBottom = "5px";

        const select = document.createElement("select");
        select.id = "cartPaymentMethod";
        select.style.width = "100%";
        select.style.boxSizing = "border-box";
        select.style.padding = "12px";
        select.style.border = "1px solid #ccc";
        select.style.borderRadius = "6px";

        [
            { value: "cash", label: "Cash" },
            { value: "mpesa", label: "M-Pesa (STK Push)" }
        ].forEach(optionData => {
            const option = document.createElement("option");
            option.value = optionData.value;
            option.textContent = optionData.label;
            select.appendChild(option);
        });

        wrapper.append(label, select);
        if (customer?.parentNode) {
            customer.parentNode.insertBefore(wrapper, customer.nextSibling);
        } else {
            anchor.insertBefore(wrapper, get("completeCartSaleButton") || null);
        }

        paymentMethodSelect = select;
        select.addEventListener("change", updatePaymentFields);
        updatePaymentFields();
        return select;
    }

    function updatePaymentFields() {
        const method = get("cartPaymentMethod")?.value || "cash";
        const phone = get("cartMpesaPhoneWrapper");
        if (phone) phone.style.display = method === "mpesa" ? "block" : "none";

        const button = get("completeCartSaleButton");
        if (button && !savingSale && !pendingCheckoutId) {
            button.textContent = method === "cash" ? "Complete Cash Sale" : "Pay with M-Pesa";
        }
    }

    function ensureMpesaPhoneInput() {
        if (get("cartMpesaPhone")) return get("cartMpesaPhone");

        const customer = get("cartCustomerName");
        const anchor = customer?.parentNode ||
            get("completeCartSaleButton")?.parentNode;

        if (!anchor) return null;

        const wrapper = document.createElement("div");
        wrapper.id = "cartMpesaPhoneWrapper";
        wrapper.style.margin = "10px 0";

        const label = document.createElement("label");
        label.htmlFor = "cartMpesaPhone";
        label.textContent = "Customer M-Pesa phone number";
        label.style.display = "block";
        label.style.fontWeight = "600";
        label.style.marginBottom = "5px";

        const input = document.createElement("input");
        input.id = "cartMpesaPhone";
        input.type = "tel";
        input.inputMode = "tel";
        input.autocomplete = "tel";
        input.placeholder = "07XXXXXXXX or 2547XXXXXXXX";
        input.style.width = "100%";
        input.style.boxSizing = "border-box";
        input.style.padding = "12px";
        input.style.border = "1px solid #ccc";
        input.style.borderRadius = "6px";

        wrapper.append(label, input);

        if (customer?.parentNode) {
            customer.parentNode.insertBefore(
                wrapper,
                customer.nextSibling
            );
        } else {
            anchor.insertBefore(
                wrapper,
                get("completeCartSaleButton") || null
            );
        }

        updatePaymentFields();
        return input;
    }

    function renderCart() {
        const container = get("salesCartItems");
        const totalElement = get("salesCartTotal");

        if (!container || !totalElement) return;

        container.innerHTML = "";

        if (!cart.length) {
            container.textContent = "No products added yet.";
            totalElement.textContent = "0.00";
            return;
        }

        cart.forEach((item, index) => {
            const card = document.createElement("div");
            card.className = "cart-item";

            const name = document.createElement("h4");
            name.textContent = item.name;

            const details = document.createElement("p");
            details.textContent =
                item.quantity + " × KSh " +
                money(item.price) + " = KSh " +
                money(item.quantity * item.price);

            const changeButton = document.createElement("button");
            changeButton.type = "button";
            changeButton.textContent = "Change Quantity";
            changeButton.disabled = savingSale;

            changeButton.onclick = function () {
                const answer = prompt(
                    "Enter new quantity for " + item.name + ":",
                    item.quantity
                );

                if (answer === null) return;

                const quantity = Number(answer);

                if (!Number.isInteger(quantity) || quantity <= 0) {
                    alert("Enter a valid whole number greater than zero.");
                    return;
                }

                const product = products.find(
                    p => String(p.id) === String(item.product_id)
                );

                if (!product) {
                    showMessage("This product is no longer available.");
                    return;
                }

                const otherQuantity = cart.reduce(
                    (sum, other, i) =>
                        i !== index &&
                        String(other.product_id) === String(item.product_id)
                            ? sum + other.quantity
                            : sum,
                    0
                );

                if (quantity + otherQuantity > Number(product.stock)) {
                    alert("Not enough stock. Available: " + product.stock);
                    return;
                }

                item.quantity = quantity;
                renderCart();
            };

            const removeButton = document.createElement("button");
            removeButton.type = "button";
            removeButton.textContent = "Remove";
            removeButton.disabled = savingSale;

            removeButton.onclick = function () {
                cart.splice(index, 1);
                renderCart();
            };

            card.append(name, details, changeButton, removeButton);
            container.appendChild(card);
        });

        totalElement.textContent = money(calculateTotal());
    }

    function createProductSearch() {
        const select = get("cartProduct");

        if (!select || !select.parentNode) return;

        productSearchInput = document.createElement("input");
        productSearchInput.type = "search";
        productSearchInput.id = "cartProductSearch";
        productSearchInput.placeholder = "Type product name to search...";
        productSearchInput.autocomplete = "off";
        productSearchInput.style.width = "100%";
        productSearchInput.style.boxSizing = "border-box";
        productSearchInput.style.padding = "12px";
        productSearchInput.style.marginBottom = "6px";

        productSearchResults = document.createElement("div");
        productSearchResults.id = "cartProductSearchResults";
        productSearchResults.style.display = "none";
        productSearchResults.style.maxHeight = "240px";
        productSearchResults.style.overflowY = "auto";
        productSearchResults.style.border = "1px solid #ccc";
        productSearchResults.style.borderRadius = "6px";
        productSearchResults.style.marginBottom = "10px";

        select.parentNode.insertBefore(productSearchInput, select);
        select.parentNode.insertBefore(productSearchResults, select);

        select.style.display = "none";

        productSearchInput.addEventListener(
            "input",
            renderProductSearchResults
        );

        productSearchInput.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                productSearchResults.style.display = "none";
            }
        });

        document.addEventListener("click", event => {
            if (
                event.target !== productSearchInput &&
                !productSearchResults.contains(event.target)
            ) {
                productSearchResults.style.display = "none";
            }
        });
    }

    function renderProductSearchResults() {
        if (!productSearchInput || !productSearchResults) return;

        const query = productSearchInput.value.trim().toLowerCase();

        productSearchResults.innerHTML = "";

        if (!query) {
            productSearchResults.style.display = "none";
            return;
        }

        const matches = products.filter(product =>
            String(product.name || "").toLowerCase().includes(query)
        ).slice(0, 20);

        if (!matches.length) {
            const empty = document.createElement("div");
            empty.textContent = "No matching products found.";
            empty.style.padding = "10px";            productSearchResults.appendChild(empty);
            productSearchResults.style.display = "block";
            return;
        }

        matches.forEach(product => {
            const result = document.createElement("button");
            result.type = "button";
            result.textContent =
                product.name + " — Stock: " + product.stock +
                " — KSh " + money(product.price);

            result.style.display = "block";
            result.style.width = "100%";
            result.style.textAlign = "left";
            result.style.padding = "12px";
            result.style.margin = "2px 0";
            result.style.cursor = "pointer";

            result.addEventListener("click", function () {
                get("cartProduct").value = String(product.id);
                productSearchInput.value = product.name;
                productSearchResults.style.display = "none";
                get("cartQuantity")?.focus();
            });

            productSearchResults.appendChild(result);
        });

        productSearchResults.style.display = "block";
    }

    async function loadCartProducts() {
        const select = get("cartProduct");
        if (!select) return;

        const shopId = currentShopId();

        products = [];
        select.innerHTML = "";

        const first = document.createElement("option");
        first.value = "";

        if (!shopId) {
            first.textContent = "Select a shop first";
            select.appendChild(first);
            showMessage("Waiting for your shop selection...");
            return;
        }

        first.textContent = "Loading products...";
        select.appendChild(first);

        loadingShopId = shopId;

        try {
            const { data, error } = await db.from("products")
                .select("id, name, price, stock, shop_id")
                .eq("shop_id", shopId)
                .order("name");

            if (error) throw error;

            if (currentShopId() !== shopId) return;

            products = data || [];
            select.innerHTML = "";

            const option = document.createElement("option");
            option.value = "";
            option.textContent = "Choose a product";
            select.appendChild(option);

            products.forEach(product => {
                const productOption = document.createElement("option");
                productOption.value = product.id;
                productOption.textContent =
                    product.name + " — Stock: " + product.stock +
                    " — KSh " + money(product.price);

                select.appendChild(productOption);
            });

            if (productSearchInput) productSearchInput.value = "";

            if (productSearchResults) {
                productSearchResults.style.display = "none";
            }

            showMessage(products.length
                ? "Products loaded. Search and add items."
                : "No products found in this shop.");

        } catch (error) {
            if (currentShopId() !== shopId) return;

            select.innerHTML =
                '<option value="">Could not load products</option>';

            showMessage("Product loading failed: " + error.message);

        } finally {
            if (loadingShopId === shopId) loadingShopId = null;
        }
    }

    function addCartItem() {
        if (savingSale || pendingCheckoutId) {
            showMessage("Please finish checking the pending M-Pesa payment first.");
            return;
        }

        if (!currentShopId()) {
            showMessage("Select a shop before adding products.");
            return;
        }

        const productSelect = get("cartProduct");
        const quantityElement = get("cartQuantity");

        if (!productSelect || !quantityElement) return;

        const productId = productSelect.value;
        const quantity = Number(quantityElement.value);

        if (!productId) {
            showMessage("Please search for and select a product.");
            return;
        }

        if (!Number.isInteger(quantity) || quantity <= 0) {
            showMessage("Enter a valid whole-number quantity.");
            return;
        }

        const product = products.find(
            item => String(item.id) === String(productId)
        );

        if (!product) {
            showMessage("Product not found. Refresh the product list.");
            return;
        }

        const existing = cart.find(
            item => String(item.product_id) === String(product.id)
        );

        const requestedQuantity =
            quantity + (existing ? existing.quantity : 0);

        if (requestedQuantity > Number(product.stock)) {
            showMessage(
                "Not enough stock for " + product.name +
                ". Available stock: " + product.stock
            );
            return;
        }

        if (existing) {
            existing.quantity += quantity;
        } else {
            cart.push({
                product_id: product.id,
                name: product.name,
                price: Number(product.price),
                quantity
            });
        }

        quantityElement.value = "1";
        productSelect.value = "";

        if (productSearchInput) productSearchInput.value = "";

        if (productSearchResults) {
            productSearchResults.style.display = "none";
        }

        showMessage(product.name + " added to cart.");
        renderCart();
    }

    function downloadReceipt() {
        if (!lastReceipt) {
            showMessage("There is no completed receipt to download.");
            return;
        }

        try {
            if (!window.jspdf || !window.jspdf.jsPDF) {
                throw new Error("PDF service is unavailable.");
            }

            const { jsPDF } = window.jspdf;
            const doc = new jsPDF();
            const receipt = lastReceipt;
            const pageWidth = doc.internal.pageSize.getWidth();
            const shopName = receipt.shopName || "Your Shop";

            doc.setFont("helvetica", "bold");
            doc.setFontSize(19);

            const shopNameLines = doc.splitTextToSize(
                shopName,
                pageWidth - 30
            );

            doc.text(shopNameLines, pageWidth / 2, 20, {
                align: "center"
            });

            let y = 20 + shopNameLines.length * 8;

            doc.setFontSize(12);
            doc.text("SALES RECEIPT", pageWidth / 2, y, {
                align: "center"
            });

            y += 8;

            doc.setFont("helvetica", "normal");
            doc.setFontSize(10);
            doc.line(15, y, pageWidth - 15, y);

            y += 9;
            doc.text("Receipt No: " + receipt.number, 15, y);
            y += 7;
            doc.text("Shop: " + shopName, 15, y);
            y += 7;
            doc.text("Date: " + receipt.date, 15, y);
            y += 7;
            doc.text(
                "Customer: " + (receipt.customer || "Walk-in Customer"),
                15,
                y
            );
            y += 7;
            doc.text("Payment method: " + (receipt.paymentMethod || "Not specified"), 15, y);

            y += 12;

            if (receipt.mpesaReceipt) {
                doc.text("M-Pesa Receipt: " + receipt.mpesaReceipt, 15, y);
                y += 8;
            }

            doc.setFont("helvetica", "bold");
            doc.text("ITEM", 15, y);
            doc.text("QTY", 112, y);
            doc.text("PRICE", 135, y);
            doc.text("TOTAL", pageWidth - 15, y, {
                align: "right"
            });

            y += 3;
            doc.line(15, y, pageWidth - 15, y);
            y += 7;

            doc.setFont("helvetica", "normal");

            receipt.items.forEach(item => {
                if (y > 265) {
                    doc.addPage();
                    y = 20;
                }

                const itemName = doc.splitTextToSize(item.name, 85);

                doc.text(itemName, 15, y);
                doc.text(String(item.quantity), 112, y);
                doc.text(money(item.price), 135, y);
                doc.text(money(item.total), pageWidth - 15, y, {
                    align: "right"
                });

                y += Math.max(8, itemName.length * 5);
            });

            y += 5;
            doc.line(15, y, pageWidth - 15, y);
            y += 10;

            doc.setFont("helvetica", "bold");
            doc.setFontSize(13);

            doc.text(
                "GRAND TOTAL: KSh " + money(receipt.total),
                pageWidth - 15,
                y,
                { align: "right" }
            );

            y += 18;

            doc.setFont("helvetica", "normal");
            doc.setFontSize(11);

            const thankYou = doc.splitTextToSize(
                "Thank you for shopping with " + shopName + "!",
                pageWidth - 30
            );

            doc.text(thankYou, pageWidth / 2, y, {
                align: "center"
            });

            y += thankYou.length * 6 + 3;

            doc.text(
                "We appreciate your business.",
                pageWidth / 2,
                y,
                { align: "center" }
            );

            doc.save(receipt.number + ".pdf");
            showMessage("Receipt downloaded successfully.");

        } catch (error) {
            console.error("Receipt error:", error);
            showMessage("Receipt download failed: " + error.message);
        }
    }

    function setCheckoutButton(label, disabled) {
        const button = get("completeCartSaleButton");
        if (!button) return;

        button.disabled = disabled;
        button.textContent = label;
    }

    async function finishPaidSale(statusData) {
        const rows = statusData.sale_details;

        if (!Array.isArray(rows) || !rows.length) {
            throw new Error(
                "Payment is recorded, but receipt details are not available yet. Please check payment status again."
            );
        }

        const savedItems = rows.map(row => ({
            name: row.product_name,
            quantity: Number(row.quantity),
            price: Number(row.price),
            total: Number(row.total)
        }));

        const savedTotal = savedItems.reduce(
            (sum, item) => sum + item.total,
            0
        );

        lastReceipt = {
            number: statusData.receipt_number || pendingReceiptNumber,
            date: kenyaDateTime(),
            customer: statusData.customer_name ||
                (get("cartCustomerName")?.value.trim() || ""),
            shopName: currentShopName(),
            items: savedItems,
            total: savedTotal,
            mpesaReceipt: statusData.mpesa_receipt_number || "",
            paymentMethod: "M-Pesa"
        };

        cart = [];
        pendingCheckoutId = null;
        pendingReceiptNumber = null;

        renderCart();

        if (get("cartCustomerName")) {
            get("cartCustomerName").value = "";
        }

        if (get("cartMpesaPhone")) {
            get("cartMpesaPhone").value = "";
        }

        showMessage(
            "M-Pesa payment confirmed! Sale recorded. Receipt: " +
            lastReceipt.number
        );

        downloadReceipt();

        await loadCartProducts();

        if (confirm(
            "Payment confirmed and sale saved. Refresh the dashboard so stock and reports update?"
        )) {
            window.location.reload();
        }
    }

    async function checkPaymentStatus(checkoutId) {
        const headers = await getAuthHeaders();

        const { data, error } = await db.functions.invoke(
            "mpesa-payment-status",
            {
                headers,
                body: {
                    checkout_request_id: checkoutId
                }
            }
        );

        if (error) {
            throw new Error(await readFunctionError(error));
        }

        if (!data || !data.success) {
            throw new Error(
                data?.error || "Could not check payment status."
            );
        }        if (data.status === "recorded") {
            await finishPaidSale(data);
            return "recorded";
        }

        if (data.status === "failed") {
            pendingCheckoutId = null;
            pendingReceiptNumber = null;

            updatePaymentFields();

            showMessage(
                "M-Pesa payment was not completed. The cart is still available. You may try again."
            );

            return "failed";
        }

        if (data.status === "paid") {
            showMessage(
                "Payment received. AYANET is recording the sale. Please wait; do not start another payment."
            );

            return "paid";
        }

        showMessage(
            "Waiting for the customer to enter the M-Pesa PIN and approve payment..."
        );

        return "initiated";
    }

    async function pollPayment(checkoutId) {
        savingSale = true;

        setCheckoutButton("Checking M-Pesa Payment...", true);

        const started = Date.now();

        try {
            while (Date.now() - started < 180000) {
                const status = await checkPaymentStatus(checkoutId);

                if (status === "recorded" || status === "failed") {
                    return;
                }

                await new Promise(resolve => setTimeout(resolve, 4000));
            }

            showMessage(
                "Payment is still pending. Do not send another prompt. Click the button to check this same payment again."
            );

            setCheckoutButton("Check M-Pesa Payment", false);

        } catch (error) {
            console.error("Payment status check error:", error);

            showMessage(
                "Could not check payment status: " +
                error.message +
                ". Your cart is safe; do not start another payment."
            );

            setCheckoutButton("Check M-Pesa Payment", false);

        } finally {
            savingSale = false;

            if (!pendingCheckoutId) {
                updatePaymentFields();
            }
        }
    }

    async function completeCashSale(shopId, customer) {
        const total = calculateTotal();
        if (!Number.isFinite(total) || total <= 0) {
            showMessage("Enter a valid sale total greater than zero.");
            return;
        }

        const receiptNumber = makeReceiptNumber();
        const items = cart.map(item => ({
            product_id: item.product_id,
            quantity: item.quantity
        }));

        if (!confirm(
            "Complete this CASH sale?\n\n" +
            "Shop: " + currentShopName() +
            "\nProducts: " + cart.length +
            "\nTotal: KSh " + money(total) +
            "\nCustomer: " + (customer || "Walk-in Customer") +
            "\n\nThis will save the sale and reduce stock."
        )) return;

        savingSale = true;
        setCheckoutButton("Saving Cash Sale...", true);
        showMessage("Recording cash sale and updating stock. Please wait...");

        try {
            const { data, error } = await db.rpc("record_cash_multi_sale", {
                p_items: items,
                p_receipt_number: receiptNumber
            });
            if (error) throw error;
            if (!Array.isArray(data) || !data.length) {
                throw new Error("The database did not return the saved sale details.");
            }

            const savedItems = data.map(row => ({
                name: row.product_name,
                quantity: Number(row.quantity),
                price: Number(row.price),
                total: Number(row.total)
            }));
            const savedTotal = savedItems.reduce((sum, item) => sum + item.total, 0);

            lastReceipt = {
                number: data[0].receipt_number || receiptNumber,
                date: kenyaDateTime(),
                customer: customer || "",
                shopName: currentShopName(),
                items: savedItems,
                total: savedTotal,
                mpesaReceipt: "",
                paymentMethod: "Cash"
            };

            cart = [];
            renderCart();
            if (get("cartCustomerName")) get("cartCustomerName").value = "";
            if (get("cartMpesaPhone")) get("cartMpesaPhone").value = "";

            showMessage("Cash sale saved successfully! Stock updated. Receipt: " + lastReceipt.number);
            downloadReceipt();
            await loadCartProducts();
        } catch (error) {
            console.error("Cash sale error:", error);
            showMessage("Cash sale could not be saved: " + errorText(error));
        } finally {
            savingSale = false;
            updatePaymentFields();
        }
    }

    async function completeCartSale() {
        if (savingSale) return;

        if (pendingCheckoutId) {
            await pollPayment(pendingCheckoutId);
            return;
        }

        const shopId = currentShopId();

        if (!shopId) {
            showMessage("Select a shop before recording sales.");
            return;
        }

        if (!cart.length) {
            showMessage("Your cart is empty. Add products first.");
            return;
        }

        const invalidItem = cart.some(item =>
            !products.some(product =>
                String(product.id) === String(item.product_id)
            )
        );

        if (invalidItem) {
            showMessage("The cart contains an item from another shop.");
            return;
        }

        const customerElement = get("cartCustomerName");
        const customer = customerElement
            ? customerElement.value.trim()
            : "";

        const paymentMethod = get("cartPaymentMethod")?.value || "cash";

        if (paymentMethod === "cash") {
            await completeCashSale(shopId, customer);
            return;
        }

        const phoneElement = ensureMpesaPhoneInput();
        const phone = phoneElement ? phoneElement.value.trim() : "";
        if (!phone) {
            showMessage("Enter the customer's M-Pesa phone number first.");
            phoneElement?.focus();
            return;
        }

        const total = calculateTotal();
        if (!Number.isSafeInteger(total) || total <= 0) {
            showMessage("M-Pesa checkout requires a positive whole-number total in KSh.");
            return;
        }

        const shopName = currentShopName();

        if (!confirm(
            "Send an M-Pesa payment request for " + shopName + "?\n\n" +
            "Products: " + cart.length +
            "\nTotal: KSh " + money(total) +
            "\nCustomer: " + (customer || "Walk-in Customer") +
            "\nPhone: " + phone +
            "\n\nThe customer will enter their M-Pesa PIN on their phone."
        )) {
            return;
        }

        savingSale = true;
        setCheckoutButton("Sending M-Pesa Prompt...", true);

        showMessage("Checking your AYANET login and contacting Safaricom...");

        const receiptNumber = makeReceiptNumber();

        const items = cart.map(item => ({
            product_id: item.product_id,
            quantity: item.quantity
        }));

        try {
            // READ THE LATEST SIGNED-IN SESSION
            const headers = await getAuthHeaders();

            // SEND THE AUTHORIZATION TOKEN EXPLICITLY
            const { data, error } = await db.functions.invoke(
                "mpesa-stk-push",
                {
                    headers,
                    body: {
                        phone,
                        shop_id: shopId,
                        customer_name: customer,
                        receipt_number: receiptNumber,
                        items
                    }
                }
            );

            if (error) {
                const message = await readFunctionError(error);

                console.error("M-Pesa function rejection:", {
                    message,
                    error
                });

                throw new Error(message);
            }

            if (!data || data.success !== true) {
                const message = data?.error || data?.warning ||
                    "Safaricom did not confirm that the prompt was sent.";

                if (data?.prompt_sent === true) {
                    showMessage(
                        "WARNING: " + message +
                        " Do not send another payment request. Check the existing payment first."
                    );

                    throw new Error(message);
                }

                throw new Error(message);
            }

            if (!data.checkout_request_id) {
                throw new Error(
                    "Payment response has no checkout reference. Do not retry until the payment is checked."
                );
            }

            pendingCheckoutId = data.checkout_request_id;
            pendingReceiptNumber = receiptNumber;

            showMessage(
                "M-Pesa prompt sent to " + phone +
                ". Ask the customer to check their phone and enter their PIN. Do not close this page."
            );

            savingSale = false;

            await pollPayment(pendingCheckoutId);

        } catch (error) {
            console.error("M-Pesa checkout error:", error);

            showMessage(
                "M-Pesa checkout error: " +
                error.message +
                ". Your cart has not been recorded. If a prompt may have been sent, do not retry until checked."
            );

        } finally {
            savingSale = false;

            if (!pendingCheckoutId) {
                updatePaymentFields();
            }
        }
    }

    // BUTTON EVENTS

    get("addCartItemButton")?.addEventListener(
        "click",
        addCartItem
    );

    get("completeCartSaleButton")?.addEventListener(
        "click",
        completeCartSale
    );

    // REFRESH PRODUCTS BUTTON

    const refreshButton = document.createElement("button");
    refreshButton.type = "button";
    refreshButton.textContent = "Load / Refresh Products";

    const productSelect = get("cartProduct");

    if (productSelect?.parentNode) {
        productSelect.parentNode.insertBefore(
            refreshButton,
            productSelect.nextSibling
        );

        refreshButton.addEventListener(
            "click",
            loadCartProducts
        );
    }

    // LAST RECEIPT BUTTON

    get("downloadLastReceiptButton")?.addEventListener(
        "click",
        downloadReceipt
    );

    // SHOP CHANGE EVENT

    window.addEventListener("ayanet-shop-changed", function () {
        if (pendingCheckoutId) {
            showMessage(
                "A payment is still pending for the previous shop. Check its payment before changing checkout."
            );

            return;
        }

        cart = [];
        products = [];
        lastReceipt = null;

        if (productSearchInput) {
            productSearchInput.value = "";
        }

        if (productSearchResults) {
            productSearchResults.style.display = "none";
        }

        renderCart();

        showMessage(
            "Shop changed. Products are being refreshed."
        );

        loadCartProducts();
    });

    // START

    createProductSearch();
    ensurePaymentMethodSelector();
    ensureMpesaPhoneInput();
    updatePaymentFields();
    renderCart();

    db.auth.onAuthStateChange(function (event, session) {
        if (
            session &&
            ["SIGNED_IN", "INITIAL_SESSION", "TOKEN_REFRESHED"].includes(event)
        ) {
            loadCartProducts();
        }
    });

});
