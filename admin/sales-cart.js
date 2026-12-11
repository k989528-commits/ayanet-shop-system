
/* =====================================
   AYANET MULTI-SHOP SALES CART
   PRODUCT SEARCH
   SHOP-SPECIFIC PRODUCTS
   STOCK VALIDATION
   MULTI-PRODUCT SALES
   SHOP-SPECIFIC PDF RECEIPTS
   KENYA DATE AND TIME
===================================== */

document.addEventListener("DOMContentLoaded", function () {

    const db = window.supabase.createClient(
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

    function currentShopId() {
        return window.AYANET_CURRENT_SHOP_ID || null;
    }

    // GET THE NAME OF THE CURRENTLY SELECTED SHOP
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

        const random = Math.random().toString(36)
            .substring(2, 8).toUpperCase();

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
                item.quantity + " × KSh " + money(item.price) +
                " = KSh " + money(item.quantity * item.price);

            const changeButton = document.createElement("button");
            changeButton.type = "button";
            changeButton.textContent = "Change Quantity";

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

                const otherQuantity = cart.reduce((sum, other, i) => {
                    return i !== index &&
                        String(other.product_id) === String(item.product_id)
                        ? sum + other.quantity : sum;
                }, 0);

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

            removeButton.onclick = function () {
                cart.splice(index, 1);
                renderCart();
            };

            card.append(name, details, changeButton, removeButton);
            container.appendChild(card);
        });

        totalElement.textContent = money(calculateTotal());
    }

    // CREATE THE PRODUCT SEARCH BOX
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

        productSearchInput.addEventListener("keydown", function (event) {
            if (event.key === "Escape") {
                productSearchResults.style.display = "none";
            }
        });

        document.addEventListener("click", function (event) {
            if (
                event.target !== productSearchInput &&
                !productSearchResults.contains(event.target)
            ) {
                productSearchResults.style.display = "none";
            }
        });
    }

    // SHOW MATCHING PRODUCTS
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
            empty.style.padding = "10px";

            productSearchResults.appendChild(empty);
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

                get("cartQuantity").focus();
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
            const { data, error } = await db
                .from("products")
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

            if (productSearchInput) {
                productSearchInput.value = "";
            }

            if (productSearchResults) {
                productSearchResults.style.display = "none";
            }

            if (!products.length) {
                showMessage("No products found in this shop.");
            } else {
                showMessage("Products loaded. Search and add items.");
            }

        } catch (error) {
            if (currentShopId() !== shopId) return;

            select.innerHTML =
                '<option value="">Could not load products</option>';

            showMessage("Product loading failed: " + error.message);

        } finally {
            if (loadingShopId === shopId) {
                loadingShopId = null;
            }
        }
    }

    function addCartItem() {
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
                quantity: quantity
            });
        }

        quantityElement.value = "1";
        productSelect.value = "";

        if (productSearchInput) {
            productSearchInput.value = "";
        }

        if (productSearchResults) {
            productSearchResults.style.display = "none";
        }

        showMessage(product.name + " added to cart.");
        renderCart();
    }

    // DOWNLOAD SHOP-SPECIFIC PDF RECEIPT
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

            // USE THE REGISTERED SHOP NAME, NOT AYANET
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

            let y = 20 + (shopNameLines.length * 8);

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
                15, y
            );

            y += 12;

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
                pageWidth - 15, y,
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
                pageWidth / 2, y,
                { align: "center"
            });

            doc.save(receipt.number + ".pdf");
            showMessage("Receipt downloaded successfully.");

        } catch (error) {
            console.error("Receipt error:", error);
            showMessage("Receipt download failed: " + error.message);
        }
    }

    async function completeCartSale() {
        if (savingSale) return;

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
            ? customerElement.value.trim() : "";

        const total = calculateTotal();
        const shopName = currentShopName();

        if (!confirm(
            "Confirm this sale for " + shopName + "?\n\n" +
            "Products: " + cart.length +
            "\nTotal: KSh " + money(total) +
            "\nCustomer: " + (customer || "Walk-in Customer")
        )) return;

        const button = get("completeCartSaleButton");
        savingSale = true;

        if (button) {
            button.disabled = true;
            button.textContent = "Saving Sale...";
        }

        showMessage("Recording your sale. Please wait...");

        const receiptNumber = makeReceiptNumber();

        const items = cart.map(item => ({
            product_id: item.product_id,
            quantity: item.quantity
        }));

        try {
            const { data, error } = await db.rpc("record_multi_sale", {
                p_items: items,
                p_receipt_number: receiptNumber
            });

            if (error) throw error;

            if (!data || !data.length) {
                throw new Error("The database returned no sale records.");
            }

            const savedItems = data.map(row => ({
                name: row.product_name,
                quantity: Number(row.quantity),
                price: Number(row.price),
                total: Number(row.total)
            }));

            const savedTotal = savedItems.reduce(
                (sum, item) => sum + item.total, 0
            );

            lastReceipt = {
                number: receiptNumber,
                date: kenyaDateTime(),
                customer: customer,
                shopName: shopName,
                items: savedItems,
                total: savedTotal
            };

            cart = [];
            renderCart();

            if (customerElement) {
                customerElement.value = "";
            }

            showMessage(
                "Sale saved successfully! Receipt: " + receiptNumber
            );

            downloadReceipt();

            await loadCartProducts();

            if (confirm(
                "Sale saved successfully.\n\n" +
                "Refresh the dashboard so stock and reports update?"
            )) {
                window.location.reload();
            }

        } catch (error) {
            console.error("Multi-product sale error:", error);
            showMessage("Sale could not be completed: " + error.message);

        } finally {
            savingSale = false;

            if (button) {
                button.disabled = false;
                button.textContent = "Complete Sale & Download Receipt";
            }
        }
    }

    // BUTTON EVENTS
    const addButton = get("addCartItemButton");

    if (addButton) {
        addButton.addEventListener("click", addCartItem);
    }

    const completeButton = get("completeCartSaleButton");

    if (completeButton) {
        completeButton.addEventListener("click", completeCartSale);
    }

    // REFRESH PRODUCTS BUTTON
    const refreshButton = document.createElement("button");
    refreshButton.type = "button";
    refreshButton.textContent = "Load / Refresh Products";

    const productSelect = get("cartProduct");

    if (productSelect && productSelect.parentNode) {
        productSelect.parentNode.insertBefore(
            refreshButton,
            productSelect.nextSibling
        );

        refreshButton.addEventListener("click", loadCartProducts);
    }

    // LAST RECEIPT BUTTON
    const downloadButton = get("downloadLastReceiptButton");

    if (downloadButton) {
        downloadButton.addEventListener("click", downloadReceipt);
    }

    // SHOP CHANGE EVENT
    window.addEventListener("ayanet-shop-changed", function () {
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

        showMessage("Shop changed. Products are being refreshed.");
        loadCartProducts();
    });

    // START
    createProductSearch();
    renderCart();

    db.auth.onAuthStateChange(function (event, session) {
        if (session && (
            event === "SIGNED_IN" ||
            event === "INITIAL_SESSION" ||
            event === "TOKEN_REFRESHED"
        )) {
            loadCartProducts();
        }
    });

});
