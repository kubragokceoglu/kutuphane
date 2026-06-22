FROM nginx:alpine

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

# Copy custom nginx config
COPY nginx.conf /etc/nginx/conf.d/

# Copy static frontend files to Nginx public dir
COPY index.html style.css app.js /usr/share/nginx/html/

# Expose Nginx port
EXPOSE 80
