# PHP 8.3 + Apache, mirroring a typical shared hosting setup (mod_rewrite + .htaccess).
FROM php:8.3-apache

RUN apt-get update \
 && apt-get install -y --no-install-recommends libjpeg62-turbo-dev libpng-dev libwebp-dev libfreetype6-dev \
 && docker-php-ext-configure gd --with-jpeg --with-webp --with-freetype \
 && docker-php-ext-install -j"$(nproc)" pdo_mysql gd exif \
 && a2enmod rewrite headers \
 && sed -ri 's/AllowOverride None/AllowOverride All/g' /etc/apache2/apache2.conf \
 && rm -rf /var/lib/apt/lists/*

COPY php.ini /usr/local/etc/php/conf.d/ediary.ini
COPY entrypoint.sh /usr/local/bin/ediary-entrypoint
RUN chmod +x /usr/local/bin/ediary-entrypoint

ENTRYPOINT ["ediary-entrypoint"]
CMD ["apache2-foreground"]
