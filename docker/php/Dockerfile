FROM php:8.4-fpm

# PostgreSQL ovladač pro PDO (libpq-dev je potřeba pro kompilaci rozšíření)
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq-dev \
    && docker-php-ext-install pdo_pgsql \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /var/www/app