FROM httpd:2.4

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

# Enable headers, SSL, and virtual hosts.
RUN sed -i \
    -e 's/^#\(LoadModule headers_module modules\/mod_headers.so\)/\1/' \
    -e 's/^#\(LoadModule ssl_module modules\/mod_ssl.so\)/\1/' \
    -e 's/^#\(LoadModule socache_shmcb_module modules\/mod_socache_shmcb.so\)/\1/' \
    -e 's/^#\(Include conf\/extra\/httpd-vhosts.conf\)/\1/' \
    /usr/local/apache2/conf/httpd.conf \
    && printf '\nListen 443\n' >> /usr/local/apache2/conf/httpd.conf

COPY cert.cnf /tmp/cert.cnf
RUN openssl req -x509 -nodes -days 3650 -newkey rsa:2048 \
    -keyout /usr/local/apache2/conf/server.key \
    -out /usr/local/apache2/conf/server.crt \
    -config /tmp/cert.cnf \
    && chmod 600 /usr/local/apache2/conf/server.key \
    && rm /tmp/cert.cnf

COPY vhosts.conf /usr/local/apache2/conf/extra/httpd-vhosts.conf
COPY www/ /usr/local/apache2/htdocs/
