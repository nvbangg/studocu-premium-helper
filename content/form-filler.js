(() => {
  "use strict";

  const TIMEOUT_MS = 8000;
  const LABELS = {
    university: [
      "university", "university / school", "school", "institution",
      "truong", "truong hoc", "truong dai hoc",
    ],
    course: ["course", "mon", "mon hoc"],
    category: ["category", "danh muc", "loai tai lieu"],
    academicYear: ["academic year", "nam hoc"],
    title: ["title", "tieu de"],
    description: ["description", "mo ta"],
  };
  let isFilling = false;
  const FIELD_NAMES = {
    university: "trường học",
    course: "môn học",
    category: "danh mục",
    academicYear: "năm học",
    title: "tiêu đề",
    description: "mô tả",
  };

  const normalize = (text) => (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[:*]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const isVisible = (element) => Boolean(
    element?.isConnected &&
    element.getClientRects().length &&
    getComputedStyle(element).visibility !== "hidden" &&
    !element.closest('[hidden], [aria-hidden="true"]')
  );

  const waitFor = (read, message) => new Promise((resolve, reject) => {
    const finish = (value, error) => {
      observer.disconnect();
      clearInterval(interval);
      clearTimeout(timeout);
      if (error) reject(error);
      else resolve(value);
    };
    const check = () => {
      try {
        const value = read();
        if (value) finish(value);
      } catch (error) {
        finish(null, error);
      }
    };
    const observer = new MutationObserver(check);
    const interval = setInterval(check, 100);
    const timeout = setTimeout(() => finish(null, new Error(message)), TIMEOUT_MS);
    observer.observe(document.body, {
      childList: true, subtree: true, attributes: true, characterData: true,
    });
    check();
  });

  const getLabel = (field) => {
    const labelledBy = field.getAttribute("aria-labelledby");
    if (labelledBy) {
      return labelledBy.split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent || "").join(" ");
    }
    return field.getAttribute("aria-label") ||
      Array.from(field.labels || []).map((label) => {
        const copy = label.cloneNode(true);
        copy.querySelectorAll("input, select, textarea").forEach((control) => control.remove());
        return copy.textContent;
      }).join(" ");
  };

  const findField = (card, key) => Array.from(card.querySelectorAll("input, select, textarea"))
    .find((field) => isVisible(field) && (
      LABELS[key].includes(normalize(getLabel(field))) ||
      field.name?.split(".").pop() === key
    ));

  const selectedButton = (card, key) => Array.from(card.querySelectorAll("button"))
    .find((button) => {
      if (!isVisible(button)) return false;
      const text = button.getAttribute("aria-label") || button.textContent;
      const separator = text.indexOf(":");
      return separator >= 0 &&
        LABELS[key].includes(normalize(text.slice(0, separator))) &&
        Boolean(normalize(text.slice(separator + 1)).replace(/\s*-\s*(edit|chinh sua)$/, "").trim());
    });

  const getCards = () => Array.from(document.querySelectorAll("main fieldset"))
    .filter((card) => isVisible(card) && card.querySelector("legend") && (
      findField(card, "course") || selectedButton(card, "course") ||
      findField(card, "university") || selectedButton(card, "university")
    ));

  const setInputValue = (field, value) => {
    const prototype = field instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  };

  const firstOption = (field) => {
    if (field.getAttribute("aria-expanded") !== "true") return null;
    const menu = document.getElementById(field.getAttribute("aria-controls"));
    if (!isVisible(menu) || menu.getAttribute("aria-busy") === "true") return null;
    return Array.from(menu.querySelectorAll('[role="option"]')).find((option) => {
      const text = normalize(option.textContent);
      return isVisible(option) && text &&
        option.getAttribute("aria-disabled") !== "true" && !option.disabled &&
        !/did we miss|add it yourself|add (a |new )?(course|university)|create (a |new )?(course|university)|them (mon|truong)|tao (mon|truong)/.test(text);
    });
  };

  const clickOption = (option) => {
    option.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    if (option.isConnected) {
      option.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
      option.click();
    }
  };

  const ensureSearchSelection = async (card, key, keyword) => {
    await waitFor(
      () => selectedButton(card, key) || findField(card, key),
      `Không tìm thấy trường ${FIELD_NAMES[key]}.`
    );
    if (selectedButton(card, key)) return;

    const field = findField(card, key);
    const query = field.value.trim() || keyword;
    field.focus();
    field.click();
    if (field.value === query) setInputValue(field, "");
    setInputValue(field, query);
    const option = await waitFor(
      () => firstOption(findField(card, key) || field),
      `Không có gợi ý hợp lệ cho ${FIELD_NAMES[key]}. Hãy chọn thủ công rồi thử lại.`
    );
    clickOption(option);
    await waitFor(
      () => selectedButton(card, key),
      `Trang chưa xác nhận lựa chọn ${FIELD_NAMES[key]}.`
    );
  };

  const hasValue = (field) => Boolean(
    field && typeof field.value === "string" && field.value.trim() &&
    field.getAttribute("aria-invalid") !== "true" &&
    (!(field instanceof HTMLSelectElement) || (
      !field.selectedOptions[0]?.disabled &&
      !field.selectedOptions[0]?.closest("optgroup[disabled]")
    ))
  );

  const ensureDropdown = async (card, key) => {
    const field = await waitFor(
      () => findField(card, key), `Không tìm thấy trường ${FIELD_NAMES[key]}.`
    );
    if (hasValue(field)) return;
    if (field.value.trim()) {
      throw new Error(`Giá trị ${FIELD_NAMES[key]} hiện có chưa hợp lệ. Hãy kiểm tra thủ công.`);
    }
    if (field.disabled) throw new Error(`Trường ${FIELD_NAMES[key]} đang bị khóa.`);

    if (field instanceof HTMLSelectElement) {
      const option = Array.from(field.options).find((item) =>
        item.value.trim() && !item.disabled && !item.closest("optgroup[disabled]")
      );
      if (!option) throw new Error(`Không có lựa chọn hợp lệ cho ${FIELD_NAMES[key]}.`);
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(field, option.value);
      field.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      field.focus();
      field.click();
      const option = await waitFor(
        () => firstOption(findField(card, key) || field),
        `Không có lựa chọn hợp lệ cho ${FIELD_NAMES[key]}.`
      );
      clickOption(option);
    }
    await waitFor(
      () => hasValue(findField(card, key)) &&
        findField(card, key).getAttribute("aria-expanded") !== "true",
      `Trang chưa xác nhận lựa chọn ${FIELD_NAMES[key]}.`
    );
  };

  const documentTitle = (card) => findField(card, "title")?.value.trim() ||
    card.querySelector("legend").textContent.trim()
      .replace(/\.(docx?|pdf|pptx?|xlsx?|txt)$/i, "")
      .replace(/[-_]+/g, " ").trim() || "Tài liệu học tập tổng hợp";

  const fillText = async (card, key, value) => {
    const field = findField(card, key);
    if (!field || hasValue(field)) return;
    if (field.value.trim()) {
      throw new Error(`Nội dung ${FIELD_NAMES[key]} hiện có chưa hợp lệ. Hãy kiểm tra thủ công.`);
    }
    if (field.disabled || field.readOnly) {
      throw new Error(`Trường ${FIELD_NAMES[key]} đang bị khóa.`);
    }
    const text = field.maxLength >= 0 ? value.slice(0, field.maxLength) : value;
    field.focus();
    setInputValue(field, text);
    field.blur();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await waitFor(
      () => hasValue(findField(card, key)) && findField(card, key).value === text,
      `Trang chưa nhận nội dung ${FIELD_NAMES[key]}.`
    );
  };

  const detailsReady = (card) => findField(card, "category") && (
    findField(card, "title") ||
    (findField(card, "academicYear") && findField(card, "description"))
  );

  const isComplete = (card) => card.isConnected &&
    selectedButton(card, "university") && selectedButton(card, "course") &&
    detailsReady(card) &&
    ["category", "academicYear", "title", "description"].every((key) => {
      const field = findField(card, key);
      return !field || hasValue(field);
    }) &&
    Array.from(card.querySelectorAll('[required], [aria-required="true"]'))
      .filter(isVisible).every(hasValue);

  const fill = async () => {
    if (isFilling) throw new Error("Một lượt tự động điền đang được xử lý.");
    isFilling = true;
    let filledCount = 0;
    let currentName = "";
    try {
      const cards = await waitFor(() => {
        const found = getCards();
        return found.length ? found : null;
      }, "Không tìm thấy biểu mẫu tài liệu. Hãy mở bước Details và chờ tải xong.");

      for (const card of cards) {
        currentName = card.querySelector("legend").textContent.trim();
        if (!card.isConnected) throw new Error("Danh sách tài liệu đã thay đổi. Hãy thử lại.");
        await ensureSearchSelection(card, "university", "Đại học");
        await ensureSearchSelection(card, "course", "a");
        await ensureDropdown(card, "category");
        await waitFor(() => detailsReady(card), "Chưa tìm thấy đầy đủ các trường thông tin tài liệu được hỗ trợ.");
        if (findField(card, "academicYear")) await ensureDropdown(card, "academicYear");
        const title = documentTitle(card);
        await fillText(card, "title", title);
        await fillText(card, "description", title);
        await waitFor(() => isComplete(card), "Thông tin bắt buộc vẫn còn thiếu hoặc chưa hợp lệ.");
        filledCount++;
      }

      if (!cards.every(isComplete)) {
        throw new Error("Một số giá trị đã thay đổi sau khi điền. Hãy kiểm tra lại biểu mẫu.");
      }
      return {
        filledCount,
        message: `Đã điền thông tin thành công cho ${filledCount} tài liệu. Hãy kiểm tra lại trước khi tiếp tục.`,
      };
    } catch (error) {
      throw new Error(`Đã điền ${filledCount} tài liệu.${currentName ? ` Lỗi ở "${currentName}":` : ""} ${error.message}`);
    } finally {
      isFilling = false;
    }
  };

  window.FormFiller = { fill };
})();
