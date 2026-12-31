<?php

namespace App\Core;

/**
 * The server's messages in the language the client asked for.
 *
 * The website sends the cookie xcity_lang=ar|en, the app the header
 * Accept-Language: ar|en (exactly that, so a browser's own long header never
 * counts). Clients that ask for nothing get the same answers as before.
 *
 * Used in one place (Response) plus the stored notifications, so the services
 * keep throwing their messages in one language.
 */
class Lang
{
    /** English → Arabic, for messages a person can meet. {x} stands for any value. */
    private const AR = [
        'Vendor registered successfully' => 'تم إنشاء حساب البائع بنجاح.',
        'Vendor restored successfully' => 'تمت إعادة تفعيل البائع.',
        'Vendor blocked successfully' => 'تم إيقاف البائع.',
        'Give a reason for blocking (3 to 500 characters)' => 'اكتب سبب الإيقاف (من 3 إلى 500 حرف).',
        // sign-in and rights
        'Authentication required' => 'يجب تسجيل الدخول أولاً.',
        'Authentication required.' => 'يجب تسجيل الدخول أولاً.',
        'Customer authentication is required' => 'يجب تسجيل الدخول أولاً.',
        'Unauthenticated. Please login first.' => 'يجب تسجيل الدخول أولاً.',
        'Authorization token is required' => 'يجب تسجيل الدخول أولاً.',
        'Invalid or missing authentication token' => 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
        'Invalid or revoked token' => 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
        'Invalid authentication session.' => 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
        'Token has expired' => 'انتهت الجلسة. سجّل الدخول مرة أخرى.',
        'Authentication account not found' => 'الحساب غير موجود.',
        'Account is not active' => 'هذا الحساب غير مفعّل.',
        'Login is disabled' => 'تسجيل الدخول متوقف لهذا الحساب.',
        'Vendor profile not found or inactive' => 'حساب التاجر غير موجود أو غير مفعّل.',
        'Password changed. Other devices have been signed out.' => 'تم تغيير كلمة المرور، وتم تسجيل الخروج من الأجهزة الأخرى.',
        'If this email belongs to an account, we have sent a link to it.' => 'إذا كان هذا البريد مسجلًا لدينا فقد أرسلنا إليه رابطًا.',
        'Your new password is saved. You can sign in now.' => 'تم حفظ كلمة المرور الجديدة. يمكنك تسجيل الدخول الآن.',
        'Username is required' => 'اسم المستخدم مطلوب',
        'Password is required' => 'كلمة المرور مطلوبة',
        'You do not have permission to access this resource' => 'ليس لديك صلاحية لهذا الإجراء.',
        'Not authorized' => 'ليس لديك صلاحية لهذا الإجراء.',
        'Admin access required' => 'هذا الإجراء متاح لمديري المول فقط.',
        'Vendor access required' => 'هذا الإجراء متاح للتجار فقط.',
        'You are not authorized to {x}' => 'ليس لديك صلاحية لهذا الإجراء.',
        'Only customer accounts {x}' => 'هذا الإجراء متاح لحسابات العملاء فقط.',
        'Only vendor accounts {x}' => 'هذا الإجراء متاح لحسابات التجار فقط.',
        'Only system users {x}' => 'هذا الإجراء متاح لمديري المول فقط.',
        'Customer account is not linked properly' => 'حساب العميل غير مكتمل. تواصل مع الإدارة.',
        'Vendor account is not linked properly' => 'حساب التاجر غير مكتمل. تواصل مع الإدارة.',
        'Vendor account is not linked to a company' => 'حساب التاجر غير مرتبط بشركة. تواصل مع الإدارة.',

        // addresses
        'Address not found' => 'العنوان غير موجود.',
        'Address not found or does not belong to you' => 'العنوان غير موجود.',
        'full_address is required' => 'العنوان بالتفصيل مطلوب.',
        'The postcode must be a number' => 'الرمز البريدي أرقام فقط.',
        'Something went wrong on the server. Please try again later.' => 'حدث خطأ في الخادم. حاول مرة أخرى لاحقًا.',
        'full_address cannot be empty' => 'العنوان بالتفصيل مطلوب.',
        'A valid address_id is required' => 'اختر عنوان التوصيل.',
        'A valid address_id is required for checkout' => 'اختر عنوان التوصيل.',
        'A valid gov_id is required' => 'اختر المحافظة.',

        // cart and orders
        'A valid quantity is required' => 'أدخل كمية صحيحة.',
        'Quantity must be a positive integer' => 'أدخل كمية صحيحة.',
        'Invalid product quantity' => 'أدخل كمية صحيحة.',
        'Product not found' => 'المنتج غير موجود.',
        'Product is not available' => 'المنتج غير متاح.',
        'Product is no longer available' => 'المنتج لم يعد متاحًا.',
        'Selected product variant is not available' => 'المواصفات المختارة غير متاحة.',
        'Selected product variant is no longer available' => 'المواصفات المختارة لم تعد متاحة.',
        'Selected color does not match the product variant' => 'اللون المختار لا يناسب مواصفات المنتج.',
        'Please select a product variant first' => 'اختر مواصفات المنتج أولاً.',
        'Not enough stock. Available: {x}, in cart already: {x}, requested to add: {x}' => 'الكمية غير متوفرة. المتاح: {1}، في السلة: {2}، المطلوب إضافته: {3}',
        'Not enough stock for "{x}". Available: {x}, requested: {x}' => 'الكمية غير متوفرة من «{1}». المتاح: {2}، المطلوب: {3}',
        'Not enough stock{x}' => 'الكمية المطلوبة غير متوفرة.',
        'Insufficient {x}' => 'الكمية المطلوبة غير متوفرة.',
        'Cart item not found' => 'المنتج غير موجود في السلة.',
        'Cart is empty' => 'السلة فارغة.',
        'Payment method not found or inactive' => 'طريقة الدفع غير متاحة.',
        'A valid payment_method_id is required' => 'اختر طريقة الدفع.',
        'Payment method is required' => 'اختر طريقة الدفع.',
        'One of the products in your cart no longer exists' => 'أحد المنتجات في السلة لم يعد موجودًا.',
        'One of the products in your cart is no longer available' => 'أحد المنتجات في السلة لم يعد متاحًا.',
        'Selected variant is no longer available for product ID: {x}' => 'المواصفات المختارة للمنتج رقم {1} لم تعد متاحة.',
        'Please select a variant for product ID: {x}' => 'اختر مواصفات المنتج رقم {1}.',
        'Order not found' => 'الطلب غير موجود.',
        'You cannot cancel an order with status: {x}' => 'لا يمكن إلغاء الطلب في حالته الحالية.',
        'This order is already paid. Please contact support for cancellation and refund.' => 'تم دفع هذا الطلب بالفعل. تواصل مع الدعم للإلغاء واسترداد المبلغ.',
        'This order has a Paymob payment attempt that is not finalized. Please wait for the payment result before cancelling.' => 'توجد عملية دفع لم تنته بعد. انتظر نتيجتها قبل إلغاء الطلب.',
        'Order already has this status' => 'الطلب في هذه الحالة بالفعل.',
        'Cannot change order status from {x} to {x}' => 'لا يمكن نقل الطلب إلى هذه الحالة من حالته الحالية.',
        'Status is required' => 'اختر حالة الطلب.',
        'Invalid order status. Allowed: {x}' => 'حالة الطلب غير صحيحة.',
        'A valid shipping_amount is required' => 'أدخل قيمة شحن صحيحة.',
        'Invalid shipping amount' => 'أدخل قيمة شحن صحيحة.',
        'Shipping cannot be changed after a Paymob payment attempt has started.' => 'لا يمكن تعديل الشحن بعد بدء عملية الدفع.',
        'Shipping can only be updated while the order is pending or confirmed' => 'لا يمكن تعديل الشحن بعد بدء تجهيز الطلب.',
        'Shipping cannot be changed for an already paid order' => 'لا يمكن تعديل الشحن بعد دفع الطلب.',

        // payments
        'This order has already been paid' => 'تم دفع هذا الطلب بالفعل.',
        'This order already has a successful payment attempt' => 'تم دفع هذا الطلب بالفعل.',
        'Cannot pay for a cancelled order' => 'لا يمكن دفع طلب ملغي.',
        'A Paymob payment attempt is already in progress' => 'توجد عملية دفع جارية بالفعل.',
        'Payment method cannot be changed after payment is completed' => 'لا يمكن تغيير طريقة الدفع بعد إتمام الدفع.',
        'Payment method cannot be changed after a Paymob attempt has started' => 'لا يمكن تغيير طريقة الدفع بعد بدء عملية الدفع.',
        'Cash payment can only be confirmed after order delivery' => 'لا يمكن تأكيد استلام النقد قبل تسليم الطلب.',
        'This order does not use Cash on Delivery' => 'هذا الطلب ليس بالدفع عند الاستلام.',
        'Customer email is required{x}' => 'أضف بريدك الإلكتروني إلى الحساب قبل الدفع.',
        'Vendor email is required for Paymob payment' => 'أضف بريدك الإلكتروني إلى الحساب قبل الدفع.',
        'Customer phone number is required by Paymob' => 'أضف رقم هاتفك إلى الحساب قبل الدفع.',
        'Unable to connect to Paymob: {x}' => 'تعذر الاتصال ببوابة الدفع. حاول مرة أخرى.',

        // shops and rent
        'Store not found' => 'المحل غير موجود.',
        'Mall not found' => 'المول غير موجود.',
        'Floor not found' => 'الدور غير موجود.',
        'This store is inactive' => 'هذا المحل مغلق حاليًا.',
        'This store is available for rental' => 'هذا المحل متاح للإيجار.',
        'This store is currently available for rental' => 'هذا المحل متاح للإيجار حاليًا.',
        'Customer can enter this store' => 'يمكنك الدخول إلى هذا المحل.',
        'Current tenant can enter this store' => 'يمكنك الدخول إلى محلك.',
        'This store is occupied by another vendor' => 'هذا المحل مؤجر لتاجر آخر.',
        'You cannot enter this store' => 'لا يمكنك الدخول إلى هذا المحل.',
        'Store not found or inactive' => 'المحل غير موجود أو مغلق.',
        'Store is not available' => 'المحل غير متاح.',
        'Store is not available for rental' => 'هذا المحل غير متاح للإيجار.',
        'Store is no longer available for rental' => 'هذا المحل لم يعد متاحًا للإيجار.',
        'Store is already assigned to another vendor' => 'هذا المحل مؤجر لتاجر آخر.',
        'Store is already assigned to a vendor' => 'هذا المحل مؤجر بالفعل.',
        'Store monthly rent is not configured' => 'لم يتم تحديد إيجار هذا المحل بعد.',
        'Vendor already has a pending rental request for this store' => 'لديك طلب إيجار لهذا المحل في انتظار الموافقة.',
        'Vendor already has an active rental for this store' => 'لديك عقد إيجار نشط لهذا المحل.',
        'Only Paymob Card is currently supported for rental payments' => 'دفع الإيجار متاح بالبطاقة فقط حاليًا.',
        'Rental not found' => 'عقد الإيجار غير موجود.',
        'Rental request not found' => 'طلب الإيجار غير موجود.',
        'Only pending rental requests can be approved' => 'يمكن الموافقة على الطلبات المنتظرة فقط.',
        'Rental has expired' => 'انتهى عقد الإيجار.',
        'Rental renewal period has expired' => 'انتهت فترة تجديد الإيجار.',
        'Rental is not eligible for payment' => 'لا يمكن دفع هذا الإيجار الآن.',
        'Rental is no longer eligible for payment' => 'لا يمكن دفع هذا الإيجار الآن.',
        'This rent payment is not available for payment' => 'لا يمكن دفع هذا الإيجار الآن.',
        'No unpaid rent payment found' => 'لا يوجد إيجار مستحق الدفع.',
        'A payment attempt is already in progress for this rent period' => 'توجد عملية دفع جارية لهذه الفترة.',
        'There is already a pending payment attempt for this rent period' => 'توجد عملية دفع جارية لهذه الفترة.',
        'Rent payment details changed; please try again' => 'تغيرت بيانات الدفع. حاول مرة أخرى.',
        'Shop name is required' => 'اسم المحل مطلوب.',
        'Shop name cannot be empty' => 'اسم المحل مطلوب.',
        'Shop name already exists' => 'اسم المحل مستخدم بالفعل.',
        'Floor number must be an integer' => 'أدخل رقم دور صحيحًا.',

        // adverts
        'No active advertisement package is available' => 'لا توجد باقة إعلانية متاحة الآن.',
        'No active advertising package is available' => 'لا توجد باقة إعلانية متاحة الآن.',
        'Advertising subscription requires an active rental' => 'الاشتراك الإعلاني يحتاج إلى عقد إيجار نشط.',
        'An active advertisement subscription is required' => 'تحتاج إلى اشتراك إعلاني نشط.',
        'This store already has an active advertising subscription' => 'لدى هذا المحل اشتراك إعلاني نشط بالفعل.',
        'Advertisement payment is already in progress' => 'توجد عملية دفع جارية للإعلان.',
        'An advertisement payment is already in progress' => 'توجد عملية دفع جارية للإعلان.',
        'Advertisement auto-renewal is already cancelled' => 'تم إلغاء التجديد التلقائي من قبل.',
        'Advertisement title is required' => 'عنوان الإعلان مطلوب.',
        'Advertisement title cannot exceed 200 characters' => 'عنوان الإعلان يجب ألا يتجاوز 200 حرف.',
        'Advertisement description is too long' => 'وصف الإعلان طويل جدًا.',
        'Advertisement media file is missing' => 'اختر صورة أو فيديو للإعلان.',
        'You do not have an active assignment for this store' => 'هذا المحل ليس مؤجرًا لك حاليًا.',
        'Advertisement not found' => 'الإعلان غير موجود.',

        // files
        'Image must not exceed 10 MB' => 'حجم الصورة يجب ألا يتجاوز 10 ميجابايت.',
        'Video must not exceed 50 MB' => 'حجم الفيديو يجب ألا يتجاوز 50 ميجابايت.',
        'Only MP4 videos are allowed' => 'المسموح به فيديو MP4 فقط.',
        'Image size must not exceed 5 MB' => 'حجم الصورة يجب ألا يتجاوز 5 ميجابايت.',
        'Logo size must not exceed 5 MB.' => 'حجم الشعار يجب ألا يتجاوز 5 ميجابايت.',
        'Only JPG, PNG and WEBP images are allowed' => 'المسموح به صور JPG و PNG و WEBP فقط.',
        'Only JPG, PNG and WEBP images are allowed.' => 'المسموح به صور JPG و PNG و WEBP فقط.',
        'Invalid image file' => 'ملف الصورة غير صالح.',
        'Invalid uploaded image' => 'ملف الصورة غير صالح.',
        'Invalid uploaded logo.' => 'ملف الشعار غير صالح.',
        'Image upload failed. Error code: {x}' => 'تعذر رفع الصورة. حاول مرة أخرى.',
        'Logo upload failed. Please try again.' => 'تعذر رفع الشعار. حاول مرة أخرى.',
        'Audio file must not exceed 20 MB' => 'حجم ملف الصوت يجب ألا يتجاوز 20 ميجابايت.',
        'Only MP3 audio files are allowed' => 'المسموح به ملفات MP3 فقط.',
        'Track title is required' => 'اسم الأغنية مطلوب.',
        'Track title cannot exceed 255 characters' => 'اسم الأغنية يجب ألا يتجاوز 255 حرفًا.',
        'Audio track not found' => 'الأغنية غير موجودة.',

        // products
        'Product name (Arabic or English) is required' => 'أدخل اسم المنتج بالعربي أو الإنجليزي.',
        'Selling price must be numeric' => 'أدخل سعرًا صحيحًا.',
        'Selling price must be a non-negative number' => 'أدخل سعرًا صحيحًا.',
        'Stock quantity must be a non-negative number' => 'أدخل كمية مخزون صحيحة.',
        'discount_value must be a non-negative number' => 'أدخل قيمة خصم صحيحة.',
        'Discount percentage cannot exceed 100%' => 'لا يمكن أن تتجاوز نسبة الخصم 100%.',
        'An enabled discount must have a value greater than zero' => 'أدخل قيمة خصم أكبر من صفر.',
        'Fixed discount cannot exceed the product selling price' => 'الخصم الثابت أكبر من سعر المنتج.',
        'Fixed discount exceeds the price of one or more variants' => 'الخصم الثابت أكبر من سعر إحدى النسخ.',
        'Variant selling price cannot be lower than the product fixed discount' => 'سعر النسخة أقل من الخصم الثابت للمنتج.',
        'Arabic or English attribute name is required' => 'أدخل اسم الخاصية بالعربي أو الإنجليزي.',
        'This attribute already exists' => 'هذه الخاصية موجودة بالفعل.',
        'Arabic and English value names are required' => 'أدخل اسم القيمة بالعربي والإنجليزي.',
        'This value already exists for this attribute' => 'هذه القيمة موجودة بالفعل لهذه الخاصية.',
        'Required attribute {x} is missing' => 'اختر قيمة لكل الخصائص المطلوبة.',
        'This variant combination already exists' => 'هذه التركيبة موجودة بالفعل.',
        'Variant not found' => 'النسخة غير موجودة.',
        'Variant is already inactive' => 'النسخة متوقفة بالفعل.',
        'Variant is already active' => 'النسخة مفعّلة بالفعل.',
        'This product already has another placement in this store' => 'المنتج موجود بالفعل في مكان آخر داخل المحل.',

        // reviews
        'Review not found' => 'التقييم غير موجود.',
        'Rating must be an integer between 1 and 5' => 'اختر تقييمًا من نجمة إلى خمس نجوم.',
        'You can only review products you have purchased and received' => 'يمكنك تقييم المنتجات التي اشتريتها واستلمتها فقط.',
        'You have already reviewed this product' => 'لقد قيّمت هذا المنتج من قبل.',
        'You can only review a store after receiving its order' => 'يمكنك تقييم المتجر بعد استلام الطلب فقط.',
        'You have already reviewed this order' => 'لقد قيّمت هذا الطلب من قبل.',
        'Review text cannot exceed 2000 characters' => 'نص التقييم يجب ألا يتجاوز 2000 حرف.',

        // avatar, try-on, voice
        'A newer avatar is already saved' => 'توجد شخصية أحدث محفوظة بالفعل.',
        'Only a 3D model waiting for review {x}' => 'هذا المنتج ليس في انتظار المراجعة.',
        'Size {x} appears twice' => 'المقاس {1} مكرر.',
        'rows[{x}].size_label is required{x}' => 'اكتب اسم كل مقاس.',
        'rows[{x}] must be between {x}' => 'القياسات يجب أن تكون بين 10 و 300 سم.',
        'rows[{x}].{x} must be between {x}' => 'القياسات يجب أن تكون بين 10 و 300 سم.',
        'rows[{x}] needs at least one measurement in cm' => 'أدخل قياسًا واحدًا على الأقل لكل مقاس.',
        'Voice chat is not available.' => 'المحادثة الصوتية غير متاحة الآن.',
        'Only customers can use voice chat.' => 'المحادثة الصوتية للعملاء فقط.',

        // answers to a finished action
        'Item added to cart successfully' => 'تمت إضافة المنتج للسلة بنجاح',
        'Order(s) placed successfully' => 'تم إنشاء طلبك بنجاح',
        'Order cancelled successfully' => 'تم إلغاء الطلب',
        'Order status updated successfully' => 'تم تحديث حالة الطلب',
        'Order shipping updated successfully' => 'تم حفظ مصاريف الشحن',
        'Cash payment confirmed successfully' => 'تم تأكيد استلام الدفع النقدي',
        'Rental request created successfully' => 'تم إرسال طلب الإيجار',
        'Advertisement submitted successfully and is awaiting review' => 'تم إرسال الإعلان للمراجعة',
    ];

    /** Arabic → English: stored notifications, and messages without their own message_en. */
    private const EN = [
        'تم تفعيل حسابك' => 'Your account is active',
        'حساب البائع مفعل. يمكنك طلب استئجار محل، وتراجع الإدارة كل طلب إيجار وكل إعلان.' => 'Your vendor account is active. You can request a shop rental. The mall reviews every rental request and every advert.',
        'طلب جديد' => 'New order',
        'وصلك طلب جديد رقم {x}' => 'You have a new order, number {1}',
        'تحديث حالة الطلب' => 'Order update',
        'تم تأكيد طلبك رقم {x}' => 'Your order {1} was confirmed',
        'جاري تجهيز طلبك رقم {x}' => 'Your order {1} is being prepared',
        'تم شحن طلبك رقم {x}' => 'Your order {1} was shipped',
        'تم تسليم طلبك رقم {x}' => 'Your order {1} was delivered',
        'تم إلغاء طلبك رقم {x}' => 'Your order {1} was cancelled',
        'تمت الموافقة على طلب الإيجار' => 'Your rent request was approved',
        'تمت الموافقة على طلب استئجار المحل {x}. يمكنك الآن دفع الإيجار لتفعيل المحل.' => 'Your request to rent store {1} was approved. You can now pay the rent to open it.',
        'تم تأكيد دفع الإيجار' => 'Rent payment confirmed',
        'تم تأكيد دفع إيجار المتجر بنجاح للفترة من {x} إلى {x}.' => 'The rent for {1} to {2} was paid.',
        'فشل دفع الإيجار' => 'Rent payment failed',
        'دفعة تحتاج إلى مراجعة' => 'A payment needs a check',
        'تم دفع {x} (عملية Paymob رقم {x}، المرجع {x}) ولم يُفتح أي شيء مقابلها. راجعها، فقد يلزم رد المبلغ.' => '{1} was paid (Paymob transaction {2}, reference {3}) but nothing was opened for it. Please check: it may need a refund.',
        'تعذر تأكيد عملية دفع الإيجار. يمكنك إعادة المحاولة من صفحة إدارة الإيجار.' => 'The rent payment could not be confirmed. You can try again from the rent page.',
        'تنبيه: اقتراب انتهاء الإيجار' => 'Your rent ends soon',
        'متبقي 3 أيام على انتهاء عقد إيجار المحل {x}، وتاريخ انتهاء العقد هو {x}. يمكنك تجديد الإيجار لتجنب انتهاء التعاقد.' => 'The rent of store {1} ends in 3 days, on {2}. Renew it to keep the store.',
        'بدأت فترة السماح للإيجار' => 'The grace period has started',
        'انتهى عقد إيجار المحل {x}، وبدأت فترة السماح لمدة 3 أيام حتى {x}. يرجى تجديد الإيجار قبل انتهاء المهلة.' => 'The rent of store {1} has ended. You have a 3 day grace period until {2}. Please renew before then.',
        'انتهى عقد الإيجار' => 'The rent has ended',
        'انتهى عقد إيجار المحل {x} وانتهت فترة السماح، وتم إنهاء التعيين وإتاحة المحل للتأجير.' => 'The rent of store {1} and its grace period have ended. The store is open for rent again.',
        'تمت الموافقة على إعلانك 🎉' => 'Your advert was approved 🎉',
        'تمت الموافقة على إضافة إعلانك، يمكنك الآن نشر إعلانك في X CITY Mall.' => 'Your advert was approved. You can now show it in XCity Mall.',
        'تمت الموافقة على حسابك' => 'Your account was approved',
        'لم تتم الموافقة على حسابك' => 'Your account was not approved',
        'تمت الموافقة على حساب البائع. يمكنك الآن استئجار محل وبدء البيع.' => 'Your vendor account was approved. You can now rent a store and start selling.',
        'لم تتم الموافقة على حساب البائع. السبب: {x}' => 'Your vendor account was not approved. Reason: {1}',
    ];

    private const ARABIC = '/\p{Arabic}/u';

    /** 'ar', 'en', or null when the client did not ask. */
    public static function wanted(): ?string
    {
        foreach ([$_COOKIE['xcity_lang'] ?? '', $_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? ''] as $asked) {
            if ($asked === 'ar' || $asked === 'en') {
                return $asked;
            }
        }

        return null;
    }

    /** The text in the wanted language, or null when there is no translation. */
    public static function find(string $text): ?string
    {
        $lang = self::wanted();
        if ($lang === null || $text === '') {
            return $text;
        }

        $list = $lang === 'ar' ? self::AR : self::EN;
        if (isset($list[$text])) {
            return $list[$text];
        }

        foreach ($list as $from => $to) {
            if (!str_contains($from, '{x}')) {
                continue;
            }
            $pattern = '/^' . str_replace('\{x\}', '(.*?)', preg_quote($from, '/')) . '$/us';
            if (preg_match($pattern, $text, $m) === 1) {
                return preg_replace_callback('/\{(\d)\}/', fn ($p) => $m[(int) $p[1]] ?? '', $to);
            }
        }

        // already in that language? (last, because an English message can hold an Arabic name)
        return (preg_match(self::ARABIC, $text) === 1) === ($lang === 'ar') ? $text : null;
    }

    /** For stored texts: unknown ones (written by people) stay as they are. */
    public static function text(?string $text): ?string
    {
        return $text === null ? null : (self::find($text) ?? $text);
    }

    /**
     * An answer's "message" and field errors in the wanted language. A technical
     * English message becomes a plain Arabic one; message_en keeps the original.
     */
    public static function answer(array $data, int $status): array
    {
        $lang = self::wanted();
        if ($lang === null) {
            return $data;
        }

        if (isset($data['message']) && is_string($data['message'])) {
            $original = $data['message'];
            if ($lang === 'en' && !empty($data['message_en'])) {
                $data['message'] = $data['message_en'];
            } else {
                $data['message'] = self::find($original)
                    ?? ($lang === 'en' ? $original
                        : ($status < 400 ? 'تم بنجاح' : 'تعذر تنفيذ الطلب. راجع البيانات وحاول مرة أخرى.'));
                if ($lang === 'ar' && $data['message'] !== $original) {
                    $data['message_en'] ??= $original;
                }
            }
        }

        if ($lang === 'en' && !empty($data['errors'])) {
            $errors = (array) $data['errors'];
            foreach ($errors as $field => $error) {
                if (is_array($error) && !empty($error['message_en'])) {
                    $errors[$field]['message'] = $error['message_en'];
                }
            }
            $data['errors'] = (object) $errors;
        }

        return $data;
    }
}
