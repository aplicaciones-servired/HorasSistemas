FROM nginx:stable-alpine3.19-slim

RUN rm -rf /usr/share/nginx/html/*
COPY nginx.conf /etc/nginx/nginx.conf
COPY client/dist /usr/share/nginx/html
RUN test -f /usr/share/nginx/html/index.html \
    && find /usr/share/nginx/html -type d -exec chmod 755 {} + \
    && find /usr/share/nginx/html -type f -exec chmod 644 {} + \
    && chmod 644 /etc/nginx/nginx.conf
