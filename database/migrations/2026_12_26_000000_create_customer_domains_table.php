<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class () extends Migration {
    public function up(): void
    {
        Schema::create('customer_domains', function (Blueprint $table): void {
            $table->id();
            // Whom the domain belongs to: a shop, a team, a user. For models with a UUID: nullableUuidMorphs.
            $table->nullableMorphs('owner');
            // Several customers may type the same name. Only the one who proves it gets it, and the database holds a
            // connected name once: connected_name is empty until then.
            $table->string('name', 253)->index();
            $table->string('connected_name', 253)->nullable()->unique();
            $table->string('proof', 32);
            $table->json('records')->nullable();
            $table->json('problems')->nullable();
            $table->timestamp('checked_at')->nullable();
            $table->timestamp('connected_at')->nullable();
            $table->timestamp('failing_since')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_domains');
    }
};
