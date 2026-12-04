<?php
/**
 * Harbor theme functions.
 *
 * @package Harbor
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

function harbor_setup() {
    add_theme_support( 'title-tag' );
    add_theme_support( 'post-thumbnails' );
    register_nav_menus(
        array(
            'primary' => __( 'Primary menu', 'harbor' ),
        )
    );
}
add_action( 'after_setup_theme', 'harbor_setup' );

function harbor_enqueue_assets() {
    wp_enqueue_style(
        'harbor-style',
        get_stylesheet_uri(),
        array(),
        wp_get_theme()->get( 'Version' )
    );
}
add_action( 'wp_enqueue_scripts', 'harbor_enqueue_assets' );
