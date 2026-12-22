<?php

namespace Tests\Feature\Api\V1;

use App\Models\Contact;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ContactImportTest extends TestCase
{
    use RefreshDatabase;

    private const CSV = "\u{FEFF}Name,Company,Email,Additional emails,Phone,Address,City,Postal code,Country,Currency,Favourite colour\n"
        ."Ada Lovelace,Analytical Engines,ada@engines.test,accounts@engines.test;ops@engines.test,+63 1,21 Engine Way,Cagayan de Oro,9000,Philippines,php,blue\n"
        .",Globex,not-an-email,,,,,,,,\n"
        ."\n"
        .",,,,,,,,,,\n"
        ."Grace Hopper,,grace@navy.test,,,,,,,ZZZ,\n"
        ."Existing Person,,taken@old.test,,,,,,,,\n"
        ."Ada again,,ADA@engines.test,,,,,,,,\n"
        ."Initech,Initech,,,,,,,,,\n";

    public function test_preview_reports_each_row_without_saving(): void
    {
        $user = $this->signIn();
        Contact::factory()->for($user)->withEmail('taken@old.test')->create();

        $response = $this->post('/api/v1/contacts/import', ['file' => $this->csv(self::CSV), 'mode' => 'preview'])->assertOk();

        $response->assertJsonPath('data.summary', ['total' => 6, 'valid' => 2, 'invalid' => 2, 'duplicate' => 2, 'created' => 0])
            ->assertJsonPath('data.ignored_columns', ['favourite_colour'])
            ->assertJsonPath('data.rows.*.row', [2, 3, 6, 7, 8, 9])
            ->assertJsonPath('data.rows.*.status', ['valid', 'invalid', 'invalid', 'duplicate', 'duplicate', 'valid'])
            ->assertJsonPath('data.rows.1.errors', ['The email field must be a valid email address.'])
            ->assertJsonPath('data.rows.2.errors', ['The selected currency is invalid.'])
            ->assertJsonPath('data.rows.5.display_name', 'Initech');
        $this->assertSame(1, $user->contacts()->count());
    }

    public function test_import_creates_only_the_valid_rows(): void
    {
        $user = $this->signIn();
        Contact::factory()->for($user)->withEmail('taken@old.test')->create();

        $this->post('/api/v1/contacts/import', ['file' => $this->csv(self::CSV), 'mode' => 'import'])
            ->assertCreated()
            ->assertJsonPath('data.summary.created', 2);

        $ada = $user->contacts()->where('display_name', 'Ada Lovelace')->sole();
        $this->assertSame('Analytical Engines', $ada->company_name);
        $this->assertSame('PHP', $ada->default_currency);
        $this->assertSame(['line1' => '21 Engine Way', 'city' => 'Cagayan de Oro', 'postal_code' => '9000', 'country' => 'Philippines'], $ada->billing_address);
        $this->assertSame(['ada@engines.test', 'accounts@engines.test', 'ops@engines.test'], $ada->emails()->pluck('email')->all());
        $this->assertSame('company', $user->contacts()->where('display_name', 'Initech')->sole()->contact_type->value);
        $this->assertSame(3, $user->contacts()->count());
    }

    public function test_accepts_semicolon_separated_files(): void
    {
        $this->signIn();

        $this->post('/api/v1/contacts/import', ['file' => $this->csv("first_name;last_name;email\nAda;Lovelace;ada@x.test\n"), 'mode' => 'import'])
            ->assertCreated()
            ->assertJsonPath('data.rows.0.display_name', 'Ada Lovelace');
    }

    public function test_rejects_files_it_cannot_use(): void
    {
        $this->signIn();

        $this->post('/api/v1/contacts/import', ['file' => $this->csv(''), 'mode' => 'preview'], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->post('/api/v1/contacts/import', ['file' => $this->csv("colour,size\nred,big\n"), 'mode' => 'preview'], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors(['file' => 'No known columns were found. Use headings such as name, company, email, phone and address.']);
        $this->post('/api/v1/contacts/import', ['file' => UploadedFile::fake()->image('people.png'), 'mode' => 'preview'], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors('file');

        $rows = "name,email\n".str_repeat("Someone,someone@x.test\n", 1001);
        $this->post('/api/v1/contacts/import', ['file' => $this->csv($rows), 'mode' => 'preview'], ['Accept' => 'application/json'])
            ->assertUnprocessable()->assertJsonValidationErrors(['file' => 'A file can hold up to 1000 contacts. Split it into smaller files.']);
    }

    public function test_requires_a_token(): void
    {
        $this->post('/api/v1/contacts/import', ['file' => $this->csv("name\nAda\n"), 'mode' => 'import'], ['Accept' => 'application/json'])->assertUnauthorized();
    }

    private function csv(string $contents): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('contacts.csv', $contents);
    }

    private function signIn(): User
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        return $user;
    }
}
